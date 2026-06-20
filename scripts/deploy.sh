#!/usr/bin/env bash
set -euo pipefail

SERVER="${SERVER:-root@hetzner}"
APP_DIR="${APP_DIR:-/opt/budget}"
IMAGE="${IMAGE:-budget:latest}"
PLATFORM="${PLATFORM:-linux/amd64}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

if ! docker info >/dev/null 2>&1; then
	printf 'Docker is not running or is not reachable. Start Docker and try again.\n' >&2
	exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
	printf 'Compose file not found: %s\n' "$COMPOSE_FILE" >&2
	exit 1
fi

printf 'Building %s for %s...\n' "$IMAGE" "$PLATFORM"
docker buildx build --platform "$PLATFORM" -t "$IMAGE" --load .

printf 'Preparing %s:%s...\n' "$SERVER" "$APP_DIR"
ssh "$SERVER" "mkdir -p '$APP_DIR/data'"

printf 'Copying %s...\n' "$COMPOSE_FILE"
scp "$COMPOSE_FILE" "$SERVER:$APP_DIR/docker-compose.yml"

printf 'Uploading Docker image...\n'
docker save "$IMAGE" | gzip | ssh "$SERVER" 'gunzip | docker load'

printf 'Restarting app...\n'
ssh "$SERVER" "cd '$APP_DIR' && docker compose up -d --force-recreate"

printf 'Deployment status:\n'
ssh "$SERVER" "cd '$APP_DIR' && docker compose ps && docker logs --tail=50 budget"
