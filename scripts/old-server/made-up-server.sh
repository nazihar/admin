#!/usr/bin/env bash
# Turns GitHub's machine into a made-up server of the old memo app, with the
# same database, storage and way in as the real one. Prints the value that
# set-up.sh gives there for OLD_SERVER.
#
#   made-up-server.sh FOLDER
set -euo pipefail

folder=${1:?}
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$folder"
exec 3>&1 1>&2

# As in the old app's own docker-compose.yml.
cat > "$folder/docker-compose.yml" << 'COMPOSE'
services:
  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: app
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d app"]
      interval: 2s
      retries: 30
    ports: ["127.0.0.1:2005:5432"]
  minio:
    image: pgsty/silo:RELEASE.2026-09-16T00-00-00Z@sha256:635197cb9f36d01bee221d34d1c7d7960f6a95c48b0b6c01d99cd13bdae51a46
    command: server /data
    environment:
      MINIO_ROOT_USER: ${S3_ACCESS_KEY_ID}
      MINIO_ROOT_PASSWORD: ${S3_SECRET_ACCESS_KEY}
    healthcheck:
      test: ["CMD", "mc", "ready", "local"]
      interval: 2s
      retries: 30
COMPOSE
cat > "$folder/.env" << 'ENV'
POSTGRES_PASSWORD=made-up
S3_ACCESS_KEY_ID=made-up-user
S3_SECRET_ACCESS_KEY=made-up-password
S3_BUCKET="old-memos"
ENV

cd "$folder"
docker compose up --detach --wait --quiet-pull
made=$(mktemp -d)
(cd "$here/../.." && MADE_UP_DATABASE_URL=postgres://app:made-up@localhost:2005/app npx tsx db/make-old-memo-app.ts "$made")
docker compose cp "$made" minio:/tmp/made
docker compose exec -T minio sh -c '
  mc alias set in http://localhost:9000 made-up-user made-up-password > /dev/null
  mc mb in/old-memos && mc mirror --quiet /tmp/made in/old-memos > /dev/null && rm -rf /tmp/made'

sudo systemctl start ssh
# Its way in refuses keys in a folder that others can write to.
chmod go-w "$HOME"
MEMO_FOLDER=$folder OLD_SERVER_ADDRESS=localhost sh "$here/set-up.sh" >&3
