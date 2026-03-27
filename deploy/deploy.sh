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

# ── Ensure Docker is installed ──
if ! command -v docker &>/dev/null; then
  echo "==> Docker not found — installing"
  sudo apt-get update -y
  sudo apt-get install -y docker.io
  sudo systemctl enable --now docker
  sudo usermod -aG docker "$USER"
  # Re-exec with docker group active so the rest of this script can use it
  exec sg docker "$0 $*"
fi

# ── Verify Qdrant is running ──
echo "==> Checking Qdrant"
mkdir -p "$HOME/qdrant-data"
if ! sudo docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^veeva-qdrant$'; then
  echo "Qdrant not running — starting it"
  sudo docker start veeva-qdrant 2>/dev/null || sudo docker run -d \
    --name veeva-qdrant \
    --restart unless-stopped \
    -p 6333:6333 \
    -v "$HOME/qdrant-data:/qdrant/storage" \
    -m 400m \
    qdrant/qdrant
fi

# ── Ensure Node.js is installed ──
if ! command -v node &>/dev/null; then
  echo "==> Node.js not found — installing Node.js 20"
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

# ── Ensure PM2 is installed ──
if ! command -v pm2 &>/dev/null; then
  echo "==> PM2 not found — installing"
  sudo npm install -g pm2
fi

# ── Add swap if missing (needed for Next.js build on t2.micro) ──
if [ ! -f /swapfile ]; then
  echo "==> Creating 2 GB swap file"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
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
