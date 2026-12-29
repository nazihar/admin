#!/usr/bin/env bash
# Encrypted copies of a database, kept in Cloudflare KV. See docs/backups.md.
#
#   backup.sh make [NAME]      copy, encrypt, store, then prove it can be restored
#   backup.sh restore NAME     put a stored copy into an empty database
#
# Without KV_NAME, "make" stores nothing and only proves that it would work.
#
# The logs are public: only names, sizes and counts may be printed.
set -euo pipefail
umask 077

: "${DATABASE_URL:?}" "${BACKUP_KEY:?}"
if [ "${1:-}" != make ]; then : "${KV_NAME:?}"; fi
if [ -n "${KV_NAME:-}" ]; then : "${CLOUDFLARE_API_TOKEN:?}" "${CLOUDFLARE_ACCOUNT_ID:?}"; fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
api="https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID:-}/storage/kv/namespaces"
largest=$((25 * 1024 * 1024))

cloudflare() {
  # The token goes in through a file, so it isn't in the list of processes.
  curl --silent --show-error --fail-with-body \
    --config <(printf 'header = "Authorization: Bearer %s"' "$CLOUDFLARE_API_TOKEN") "$@"
}

# The same tools as the database, version 18.
postgres() {
  docker run --rm -i --network host --env DATABASE_URL --env TARGET_URL postgres:18 sh -c "$1"
}

ask() { # DATABASE_URL or TARGET_URL, question
  postgres "psql \"\$$1\" -v ON_ERROR_STOP=1 -qAt -f -" <<< "$2"
}

secretly() {
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" \
    3< <(printf 'backup:%s' "$BACKUP_KEY" | sha256sum | cut -d ' ' -f 1)
}

# Copies need a direct connection, not Neon's shared one.
DATABASE_URL=${DATABASE_URL/-pooler./.}
export DATABASE_URL

if [ -n "${KV_NAME:-}" ]; then
  namespace=$(cloudflare "$api?per_page=100" | jq -r --arg name "$KV_NAME" '.result[] | select(.title == $name) | .id')
  if [ -z "$namespace" ]; then
    namespace=$(cloudflare --json "$(jq -n --arg title "$KV_NAME" '{$title}')" "$api" | jq -r .result.id)
  fi
fi

store() { # name, days to keep
  cloudflare --output /dev/null --request PUT --data-binary "@$work/copy.gpg" \
    "$api/$namespace/values/$1?expiration_ttl=$(($2 * 24 * 60 * 60))"
  echo "Stored $1 for $2 days."
}

fetch() { # name
  cloudflare --output "$work/fetched.gpg" "$api/$namespace/values/$1"
  open_copy
}

open_copy() {
  secretly --output "$work/fetched" --decrypt "$work/fetched.gpg"
}

put_into() { # address of an empty database
  export TARGET_URL=$1
  if [ "$(ask TARGET_URL "select count(*) from information_schema.tables where table_schema not in ('pg_catalog', 'information_schema')")" != 0 ]; then
    echo "::error::The database to restore into is not empty."
    exit 1
  fi
  postgres 'pg_restore --no-owner --no-acl --exit-on-error --dbname "$TARGET_URL"' < "$work/fetched"
}

counts="select
  (select count(*) from information_schema.tables where table_schema in ('public', 'neon_auth')) || ' tables, ' ||
  (select count(*) from employees) || ' people'"

case "${1:-}" in
  make)
    : "${CHECK_DATABASE_URL:?}"
    # Dhaka's date, because the nightly run is shortly after midnight there.
    today=$(TZ=Asia/Dhaka date +%F)
    name=${2:-daily-$today}

    if [ "${MAY_BE_EMPTY:-}" = true ] &&
      [ "$(ask DATABASE_URL "select to_regclass('public.employees') is null")" = t ]; then
      echo "The database is still empty, so there is nothing to copy."
      exit 0
    fi

    postgres 'pg_dump --format custom --no-owner --no-acl "$DATABASE_URL"' > "$work/copy"
    before=$(ask DATABASE_URL "$counts")
    secretly --output "$work/copy.gpg" --symmetric --cipher-algo AES256 "$work/copy"
    size=$(stat -c %s "$work/copy.gpg")
    echo "The encrypted copy has $size bytes."
    if [ "$size" -gt $((largest * 7 / 10)) ]; then
      echo "::warning::The copy is over 70% of the largest size Cloudflare KV takes."
    fi

    if [ -n "${KV_NAME:-}" ]; then
      store "$name" 30
      if [[ $name == daily-*-01 ]]; then store "monthly-${today%-01}" 366; fi
      # What counts is what comes back, so restore the stored copy.
      fetch "$name"
    else
      mv "$work/copy.gpg" "$work/fetched.gpg"
      open_copy
      echo "Nothing was stored."
    fi
    put_into "$CHECK_DATABASE_URL"
    after=$(ask TARGET_URL "$counts")
    echo "Restored: $after"
    if [ "$before" != "$after" ]; then
      echo "::error::The restored copy is different. The database has: $before"
      exit 1
    fi

    if [ "${RECORD:-}" = true ]; then
      ask DATABASE_URL "insert into backups (name, size) values ('$name', $size)"
    fi
    ;;
  restore)
    : "${2:?Which copy? For example daily-2026-12-25}"
    fetch "$2"
    put_into "$DATABASE_URL"
    echo "Restored $2: $(ask TARGET_URL "$counts")"
    ;;
  *)
    echo "Use: backup.sh make [NAME] | restore NAME" >&2
    exit 2
    ;;
esac
