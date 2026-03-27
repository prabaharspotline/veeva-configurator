#!/bin/bash
# ============================================================
# Deploy / update VeevaConfigurator on EC2
# Run from the project root on the EC2 instance, or call
# remotely after git pull.
# ============================================================

set -euo pipefail

APP_DIR="$HOME/VeevaConfigurator"
APP_NAME="veeva-app"

# ── Clone or pull latest code ──
if [ -d "$APP_DIR/.git" ]; then
  echo "==> Pulling latest code"
  cd "$APP_DIR" && git pull
else
  echo "ERROR: $APP_DIR is not a git repo."
  echo "Clone first:  git clone <YOUR_REPO_URL> $APP_DIR"
  exit 1
fi

cd "$APP_DIR"

# ── Copy .env.local from home dir if not already present ──
if [ ! -f ".env.local" ] && [ -f "$HOME/.env.local" ]; then
  echo "==> Copying .env.local from home directory"
  cp "$HOME/.env.local" .env.local
fi

if [ ! -f ".env.local" ]; then
  echo "ERROR: .env.local not found. Upload it first:"
  echo "  scp .env.local ubuntu@<EC2-IP>:~/"
  exit 1
fi

# ── Verify Qdrant is running ──
echo "==> Checking Qdrant"
if ! docker ps --format '{{.Names}}' | grep -q '^veeva-qdrant$'; then
  echo "Qdrant not running — starting it"
  docker start veeva-qdrant || docker run -d \
    --name veeva-qdrant \
    --restart unless-stopped \
    -p 6333:6333 \
    -v "$HOME/qdrant-data:/qdrant/storage" \
    -m 400m \
    qdrant/qdrant
fi

# ── Install dependencies ──
echo "==> Installing dependencies"
npm ci

# ── Build Next.js ──
echo "==> Building Next.js (this may take 2-3 min on t2.micro)"
npm run build

# ── Start or restart via PM2 ──
echo "==> Starting app with PM2"
if pm2 describe "$APP_NAME" > /dev/null 2>&1; then
  pm2 restart "$APP_NAME"
else
  pm2 start "npm run start" --name "$APP_NAME"
  pm2 save
fi

echo ""
echo "======================================================"
echo " Deployed successfully!"
echo " Status:  pm2 status"
echo " Logs:    pm2 logs $APP_NAME"
echo " App:     http://$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || echo '<EC2-IP>')"
echo "======================================================"
