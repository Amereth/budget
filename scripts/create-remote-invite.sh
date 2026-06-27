#!/usr/bin/env bash
set -euo pipefail

SERVER="${SERVER:-root@hetzner}"
APP_DIR="${APP_DIR:-/opt/budget}"
SERVICE="${SERVICE:-budget}"
VERBOSE="${VERBOSE:-0}"

usage() {
	cat >&2 <<'EOF'
Usage: scripts/create-remote-invite.sh [name] [owner|member] [days]

Examples:
  scripts/create-remote-invite.sh
  scripts/create-remote-invite.sh "Alex"
  scripts/create-remote-invite.sh "Alex" owner 14
  scripts/create-remote-invite.sh owner 14

Environment:
  SERVER=root@hetzner
  APP_DIR=/opt/budget
  SERVICE=budget
  VERBOSE=1
EOF
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
	usage
	exit 0
fi

bash_quote() {
	printf '%q' "$1"
}

remote_command="cd $(bash_quote "$APP_DIR") && docker compose exec -T $(bash_quote "$SERVICE") bun run invite:create"

for arg in "$@"; do
	remote_command+=" $(bash_quote "$arg")"
done

printf 'Creating invite on %s...\n' "$SERVER" >&2

if ! output="$(ssh "$SERVER" "bash -lc $(bash_quote "$remote_command")" 2>&1)"; then
	printf '%s\n' "$output" >&2
	exit 1
fi

signup_url="$(printf '%s\n' "$output" | sed -n 's/^Signup URL: //p' | tail -n 1)"

if [[ -z "$signup_url" ]]; then
	printf 'Invite was created, but no signup URL was found in the output:\n' >&2
	printf '%s\n' "$output" >&2
	exit 1
fi

if [[ "$VERBOSE" == "1" ]]; then
	printf '%s\n' "$output" >&2
fi

printf '%s\n' "$signup_url"
