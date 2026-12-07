#!/usr/bin/env bash
# PawHub server setup: run it from this folder.
#   ./setup.sh         first-time setup (or re-run any time: it keeps your settings and data)
#   ./setup.sh pair    show a new pairing code for another phone
set -euo pipefail
cd "$(dirname "$0")"

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker with the compose plugin is needed: https://docs.docker.com/get-docker/"
  exit 1
fi

if [ "${1:-}" = pair ]; then
  docker compose exec pawhub pawhub-cli pair
  exit 0
fi

set_env() { # set_env KEY VALUE: replace the KEY= line in .env
  local tmp
  tmp=$(mktemp)
  awk -v k="$1" -v v="$2" 'BEGIN{done=0} $0 ~ "^"k"=" {print k"="v; done=1; next} {print} END{if(!done) print k"="v}' .env >"$tmp"
  cat "$tmp" >.env
  rm -f "$tmp"
}
get_env() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env"
  if [ "$(uname)" = Linux ]; then
    # under sudo, use the real user's ids so ./data stays theirs
    set_env PUID "${SUDO_UID:-$(id -u)}"
    set_env PGID "${SUDO_GID:-$(id -g)}"
  fi
fi

if [ -z "$(get_env PUBLIC_URL)" ]; then
  ip=""
  if command -v hostname >/dev/null && hostname -I >/dev/null 2>&1; then ip=$(hostname -I | awk '{print $1}'); fi
  if [ -z "$ip" ] && command -v ipconfig >/dev/null; then ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true); fi
  port=$(get_env PAWHUB_PORT)
  [ -n "$ip" ] || ip="THIS-COMPUTERS-IP"
  guess="http://$ip:${port:-8787}"
  read -r -p "Address your phone will use to reach this server [$guess]: " answer || true
  set_env PUBLIC_URL "${answer:-$guess}"
fi

mkdir -p data tailscale/state
echo "Building and starting the server (the first time takes a minute or two)..."
docker compose up -d --build

printf "Waiting for the server"
for _ in $(seq 1 30); do
  if docker compose exec -T pawhub node -e "fetch('http://127.0.0.1:8787/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; then
    echo " ready."
    docker compose exec pawhub pawhub-cli pair
    echo "Server data lives in $(pwd)/data. Back up that folder to back up everything."
    exit 0
  fi
  printf "."
  sleep 2
done
echo
echo "The server didn't come up. See what went wrong with:  docker compose logs pawhub"
exit 1
