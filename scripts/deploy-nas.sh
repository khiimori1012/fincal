#!/usr/bin/env bash
set -euo pipefail

# One-command safe sync & Docker Compose deploy to Synology NAS.
# Strictly excludes .env, data/, logs/, and local artifacts so live DB & secrets are never touched.
#
# Usage:
#   ./scripts/deploy-nas.sh [--dry-run] [--skip-tests] [--no-build]
#
# Optional env overrides:
#   NAS_USER="deploy"
#   NAS_HOST="nas.example.com"
#   NAS_SSH_PORT="22"
#   NAS_DIR="/volume1/docker/fincal"
#   FINCAL_PORT="8085"
#   DOCKER_CMD="sudo docker"   # or "docker" if SSH user is in docker group

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAS_USER="${NAS_USER:-deploy}"
NAS_HOST="${NAS_HOST:-nas.example.com}"
NAS_TARGET="${NAS_USER}@${NAS_HOST}"
# Keep supporting an explicit user@host passed by older deployments.
if [[ "$NAS_HOST" == *@* ]]; then NAS_TARGET="$NAS_HOST"; fi
NAS_SSH_PORT="${NAS_SSH_PORT:-22}"
NAS_DIR="${NAS_DIR:-/volume1/docker/fincal}"
FINCAL_PORT="${FINCAL_PORT:-8085}"
DOCKER_CMD="${DOCKER_CMD:-sudo -n docker}"

DRY_RUN=0
SKIP_TESTS=0
NO_BUILD=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --skip-tests) SKIP_TESTS=1 ;;
    --no-build) NO_BUILD=1 ;;
    -h|--help)
      sed -n '1,18p' "$0"
      exit 0
      ;;
    *)
      echo "[deploy-nas] Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

cd "$ROOT_DIR"

if [[ "$SKIP_TESTS" -eq 0 ]]; then
  echo "[deploy-nas] Running local build & test suite..."
  npm run build
  npm test
fi

RSYNC_FLAGS=(-avz --delete)
if [[ "$DRY_RUN" -eq 1 ]]; then
  RSYNC_FLAGS+=(--dry-run)
fi

echo "[deploy-nas] Syncing source tree to ${NAS_TARGET}:${NAS_DIR} (preserving .env, data/, logs/)..."
rsync "${RSYNC_FLAGS[@]}" \
  -e "ssh -p ${NAS_SSH_PORT}" \
  --exclude='.git/' \
  --include='.env.example' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='data/' \
  --exclude='data-demo-backup-*/' \
  --exclude='certs/' \
  --exclude='apps/server/data/' \
  --exclude='logs/' \
  --exclude='node_modules/' \
  --exclude='**/node_modules/' \
  --exclude='dist/' \
  --exclude='**/dist/' \
  --exclude='*.tsbuildinfo' \
  --exclude='*.db' \
  --exclude='*.db-wal' \
  --exclude='*.db-shm' \
  --exclude='*.log' \
  --exclude='*.pid' \
  --exclude='run-fincal.sh' \
  --exclude='.DS_Store' \
  --exclude='coverage/' \
  ./ "${NAS_TARGET}:${NAS_DIR}/"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[deploy-nas] Dry-run complete. No remote files changed and container not restarted."
  exit 0
fi

COMPOSE_UP_ARGS="up -d --remove-orphans"
if [[ "$NO_BUILD" -eq 0 ]]; then
  COMPOSE_UP_ARGS="up -d --build --remove-orphans"
fi

echo "[deploy-nas] Rebuilding & starting FinCal Docker container on NAS..."
ssh -p "${NAS_SSH_PORT}" "${NAS_TARGET}" "bash -lc '
  set -euo pipefail
  export PATH=\"/usr/local/bin:/usr/bin:/bin:\$PATH\"
  cd \"${NAS_DIR}\"
  if [ ! -f .env ]; then
    echo \"[deploy-nas] ERROR: ${NAS_DIR}/.env does not exist. Create it from .env.example first.\" >&2
    exit 1
  fi
  mkdir -p data/backups
  ${DOCKER_CMD} compose ${COMPOSE_UP_ARGS}

  echo \"[deploy-nas] Waiting for http://127.0.0.1:${FINCAL_PORT}/api/health ...\"
  for i in \$(seq 1 20); do
    if health_out=\$(curl -fsS \"http://127.0.0.1:${FINCAL_PORT}/api/health\" 2>/dev/null); then
      printf \"%s\\n\" \"\$health_out\"
      exit 0
    fi
    sleep 1
  done
  echo \"[deploy-nas] ERROR: Health check timed out. Recent logs:\" >&2
  ${DOCKER_CMD} compose logs --tail=50
  exit 1
'"

echo "[deploy-nas] Deployment succeeded and health check passed."
