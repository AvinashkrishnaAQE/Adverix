#!/usr/bin/env bash
# Provvex auto-deploy, run ON THE SERVER by GitHub Actions (.github/workflows/deploy.yml).
#
# Two folders take turns:
#   ~/Adverix       the live app (PM2 runs it from here)
#   ~/Adverix-next  where the new version is built, while the live site keeps running
#
# Steps: build in Adverix-next -> wait until no campaign is running -> migrate the database ->
# swap the two folders -> restart -> health check. If the health check fails, the folders are
# swapped back and the old version is restarted.
#
# The GitHub key may only run this script (forced command in ~/.ssh/authorized_keys).
set -Eeuo pipefail

BRANCH="${DEPLOY_BRANCH:-provvex-deployment}"
LIVE="$HOME/Adverix"
NEXT="$HOME/Adverix-next"
OLD="$HOME/Adverix-old"
WAIT_MINUTES="${DEPLOY_WAIT_MINUTES:-60}"
HEALTH_URL="http://127.0.0.1:4100/api/health"
SITE_URL="http://127.0.0.1:3100/login"

log() { printf '\n[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

# Only one deploy at a time.
exec 9>"$HOME/.provvex-deploy.lock"
if ! flock -n 9; then
  log "Another deploy is already running. Stopping."
  exit 1
fi

# --- 1. Prepare the build folder (first run: copy the live folder, .env files included)
if [ ! -d "$NEXT/.git" ]; then
  log "First run: creating $NEXT from the live folder"
  rm -rf "$NEXT"
  cp -a "$LIVE" "$NEXT"
fi

cd "$NEXT"
log "Fetching branch $BRANCH"
git fetch --quiet origin "$BRANCH"
git checkout --quiet -B "$BRANCH" FETCH_HEAD
git reset --quiet --hard FETCH_HEAD
COMMIT="$(git rev-parse --short HEAD)"
log "Building commit $COMMIT: $(git log -1 --pretty=%s)"

# The settings files are not in git: always take the live ones.
cp "$LIVE/backend/.env" "$NEXT/backend/.env"
cp "$LIVE/frontend/.env.production" "$NEXT/frontend/.env.production"

# --- 2. Install and build (the live site is untouched while this runs)
log "Installing packages"
npm ci --no-audit --no-fund
log "Building"
npm run build

# --- 3. Wait until no campaign is running (a restart would stop it)
running() {
  local n
  n="$(cd "$NEXT/backend" && npm run --silent campaigns:running 2>/dev/null | tail -n 1)" || true
  [[ "$n" =~ ^[0-9]+$ ]] || n="unknown"
  echo "$n"
}
waited=0
while true; do
  n="$(running)"
  if [ "$n" = "0" ]; then break; fi
  if [ "$waited" -ge "$WAIT_MINUTES" ]; then
    log "Still $n campaign(s) running after $WAIT_MINUTES minutes. Not deploying; nothing was changed on the live site."
    exit 1
  fi
  log "Campaigns running: $n. Waiting 1 minute ($waited/$WAIT_MINUTES)"
  sleep 60
  waited=$((waited + 1))
done
log "No campaigns running"

# --- 4. Database changes (the database is shared with the laptop)
log "Applying database migrations"
(cd "$NEXT/backend" && npm run db:migrate)

# --- 5. Swap folders and restart
swap() {
  rm -rf "$OLD"
  mv "$LIVE" "$OLD"
  mv "$NEXT" "$LIVE"
  mv "$OLD" "$NEXT"
}
restart() {
  pm2 restart provvex-backend provvex-frontend >/dev/null
}
healthy() {
  local i
  for i in $(seq 1 30); do
    if curl -fsS --max-time 5 "$HEALTH_URL" | grep -q '"postgres":{"ok":true}' &&
      curl -fsS --max-time 5 -o /dev/null "$SITE_URL"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

log "Switching to the new version and restarting"
swap
restart

if healthy; then
  log "Deployed $COMMIT. The site is healthy."
  exit 0
fi

log "Health check FAILED for $COMMIT. Rolling back to the previous version."
swap
restart
if healthy; then
  log "Rolled back. The previous version is live again."
else
  log "Rollback health check also failed. Check: pm2 logs provvex-backend --lines 100"
fi
exit 1
