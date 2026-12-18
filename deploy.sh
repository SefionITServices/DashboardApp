#!/usr/bin/env bash
# Safon Ads Dashboard — one-click VPS deploy/update.
# Usage on the server:  ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker not found. Install it first:"
  echo "  curl -fsSL https://get.docker.com | sh"
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example — fill in POSTGRES_PASSWORD and AUTH_SECRET, then re-run ./deploy.sh"
  echo "Generate secrets with: openssl rand -hex 32"
  exit 1
fi

if grep -q "replace-with-openssl-rand-hex-32-output" .env; then
  echo "AUTH_SECRET is still the placeholder in .env."
  echo "Generate one with: openssl rand -hex 32   (then paste it into .env)"
  exit 1
fi

PORT=$(grep -E '^HTTP_PORT=' .env | cut -d= -f2 || true)
PORT=${PORT:-80}

echo "Building and starting Safon Ads Dashboard (web :${PORT})..."
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps

echo ""
echo "Live at:  http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo localhost):${PORT}"
echo "First visit: create the admin account on the login page, then add API keys under Settings."
echo "Logs: docker compose -f docker-compose.prod.yml logs -f"
