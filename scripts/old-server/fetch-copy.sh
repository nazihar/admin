#!/usr/bin/env bash
# Fetches the copy from the old memo app's server into an empty database and a
# folder. Runs in GitHub. The log is public, so it only says how much came.
#
#   fetch-copy.sh FOLDER
set -euo pipefail
umask 077

: "${OLD_SERVER:?Save it first, see docs/old-memo-app.md}" "${OLD_DATABASE_URL:?}"
folder=${1:?}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Terminals can break the long line that people copy.
tr -d '[:space:]' <<< "$OLD_SERVER" | base64 --decode > "$work/server"
{
  read -r user
  read -r address
  read -r port
  read -r host_key
  cat > "$work/key"
} < "$work/server"
echo "memo-server $host_key" > "$work/known"

if ! ssh -i "$work/key" -p "$port" -o IdentitiesOnly=yes -o BatchMode=yes \
  -o HostKeyAlias=memo-server -o UserKnownHostsFile="$work/known" \
  -o StrictHostKeyChecking=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 \
  "$user@$address" copy > "$work/copy.tar" 2> "$work/messages"; then
  # The messages can name the server and its files.
  case $(cat "$work/messages") in
    *"Permission denied"*) why="It refused the key. Run set-up.sh there again." ;;
    *"Host key verification"*) why="It isn't the server that set-up.sh ran on." ;;
    *"timed out"* | *"refused"* | *"resolve"* | *"No route"*) why="It didn't answer. Its firewall may not let GitHub in." ;;
    *) why="Making the copy failed there. Is the old app still running?" ;;
  esac
  echo "::error::Nothing came from the old server. $why"
  exit 1
fi

# Database errors can repeat the values, and GitHub also shows the log of its
# database at the end.
postgres() {
  docker run --rm -i --network host --env OLD_DATABASE_URL postgres:18 sh -c "$1"
}
restore() {
  mkdir -p "$folder"
  tar -xf "$work/copy.tar" -C "$folder" --no-same-owner
  postgres 'psql "$OLD_DATABASE_URL" -qXv ON_ERROR_STOP=1 -f -' <<< "
    alter system set log_min_messages = panic;
    alter system set log_min_error_statement = panic;
    select pg_reload_conf();
    create table account (user_id text, provider_id text, password text);"
  # Without the rules between tables, because only some of them came.
  postgres 'pg_restore --no-owner --no-acl --exit-on-error --section pre-data --section data --dbname "$OLD_DATABASE_URL"' \
    < "$folder/database.dump"
  postgres 'psql "$OLD_DATABASE_URL" -qXv ON_ERROR_STOP=1 -c "copy account from stdin"' \
    < "$folder/passwords"
}
# On its own, because "set -e" doesn't work inside a condition.
set +e
(
  set -e
  restore
) > /dev/null 2> "$work/messages"
status=$?
set -e
rm -f "$folder/database.dump" "$folder/passwords"
if [ "$status" -ne 0 ]; then
  echo "::error::The copy came, but its database couldn't be opened."
  exit 1
fi
echo "Fetched $(find "$folder/files" -type f | wc -l) files and the database, $(stat -c %s "$work/copy.tar") bytes."
