#!/bin/sh
# Runs once on the server of the old memo app, as someone who can use docker.
# It makes a key that can only fetch a copy of the memos, and prints the value
# for the GitHub secret OLD_SERVER. It changes nothing in the old app.
#
#   set-up.sh           makes the key
#   set-up.sh remove    takes it away again
#
# See docs/old-memo-app.md.
set -eu
umask 077

memo=${MEMO_FOLDER:-/opt/memo}
address=${OLD_SERVER_ADDRESS:-memo.naziharitsolution.com}
own="$HOME/.memo-copy"
keys="$HOME/.ssh/authorized_keys"

say() { echo "$*" >&2; }
stop() { say "$*"; exit 1; }

has_key() { [ -f "$keys" ] && grep -aq ' memo-copy$' "$keys"; }

# Leaves every other key as it is, byte for byte.
remove() {
  if has_key; then
    rest="$keys.without-memo-copy"
    status=0
    LC_ALL=C grep -av ' memo-copy$' "$keys" > "$rest" || status=$?
    lines=$(LC_ALL=C grep -ac ' memo-copy$' "$keys")
    # 1 means that no other key was there.
    if [ "$status" -gt 1 ] ||
      [ "$(awk 'END { print NR }' "$rest")" -ne "$(($(awk 'END { print NR }' "$keys") - lines))" ]; then
      rm -f "$rest"
      stop "$keys couldn't be read, so nothing was changed."
    fi
    # Written over, so that the file keeps its owner and rights.
    cat "$rest" > "$keys"
    rm "$rest"
  fi
  rm -rf "$own"
}

if [ "${1:-}" = remove ]; then
  has_key || stop "This user has no such key. Run this as the user who made it."
  remove
  say "The key is gone."
  exit 0
fi

[ -f "$memo/docker-compose.yml" ] ||
  stop "The old memo app isn't in $memo. Run this with MEMO_FOLDER=/its/folder in front of sh."
(cd "$memo" && docker compose exec -T db true && docker compose exec -T minio true) < /dev/null > /dev/null 2>&1 ||
  stop "The old memo app isn't running, or this user can't use docker."

# The port that this connection came in on.
port=$(echo "${SSH_CONNECTION:-}" | cut -d ' ' -f 4)
host_key=$(cut -d ' ' -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub 2> /dev/null) ||
  stop "This server has no ed25519 key of its own. Run: sudo ssh-keygen -A"

remove
# Nothing stays behind if a step fails.
trap remove EXIT
mkdir -p "$own" "$HOME/.ssh"

# What the key runs, whatever someone asks for with it.
cat > "$own/send-copy.sh" << 'SEND'
#!/bin/sh
# Sends the memos, people and signatures of the old memo app, as one archive.
set -eu
umask 077
cd "$1"
# Only the archive may go out, and messages go beside it.
exec 3>&1 1>&2 < /dev/null

work=$(mktemp -d)
inside=/tmp/memo-copy
clean() {
  rm -rf "$work"
  docker compose exec -T minio rm -rf "$inside" || true
}
trap clean EXIT

# Without sessions, codes and everything else that doesn't move.
docker compose exec -T db sh -c 'pg_dump --format custom --no-owner --no-acl \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --table "public.\"user\"" \
  --table public.user_signatures --table public.memos \
  --table public.memo_versions --table public.memo_version_users \
  --table public.memo_attachments --table public.memo_version_attachments' \
  > "$work/database.dump"

# Only the passwords, and nothing that opens accounts at Microsoft or Google.
docker compose exec -T db sh -c 'psql --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" --quiet --no-psqlrc --command "copy (
    select user_id, provider_id, password from account
    where provider_id = '"'credential'"') to stdout"' > "$work/passwords"

bucket=$(sed -n 's/^S3_BUCKET=//p' .env | tail -n 1 | tr -d "\"'\r")
docker compose exec -T -e BUCKET="${bucket:-memo}" -e INSIDE="$inside" minio sh -c '
  set -eu
  rm -rf "$INSIDE"
  mkdir -p "$INSIDE"
  mc alias set memo-copy http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" > /dev/null
  for folder in signatures memoSignatures memoVersions memoReviews attachments; do
    if [ -n "$(mc ls "memo-copy/$BUCKET/$folder/" 2> /dev/null | head -n 1)" ]; then
      mc mirror --quiet "memo-copy/$BUCKET/$folder" "$INSIDE/$folder" > /dev/null
    fi
  done
  mc alias remove memo-copy > /dev/null'
docker compose cp "minio:$inside" "$work/files" > /dev/null

tar -C "$work" -cf - database.dump passwords files >&3
SEND

ssh-keygen -q -t ed25519 -N "" -C memo-copy -f "$own/key"
# A last line without an end would swallow the new one.
if [ -s "$keys" ] && [ -n "$(tail -c 1 "$keys")" ]; then echo >> "$keys"; fi
echo "restrict,command=\"sh $own/send-copy.sh $memo\" $(cat "$own/key.pub")" >> "$keys"

say "Save this as the secret OLD_SERVER in GitHub. Don't send it to anyone:"
say ""
{
  echo "$(id -un)"
  echo "$address"
  echo "${port:-22}"
  echo "$host_key"
  cat "$own/key"
} | base64 | tr -d '\n'
echo
# It is needed only in GitHub.
rm "$own/key"
trap - EXIT
