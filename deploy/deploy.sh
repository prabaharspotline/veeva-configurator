#!/bin/bash
# ============================================================
# Deploy / update VeevaConfigurator on EC2
# Self-contained: installs all missing dependencies.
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

# ── Add swap if missing (Next.js build needs ~1.5 GB on t2.micro) ──
if [ ! -f /swapfile ]; then
  echo "==> Creating 2 GB swap file"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

# ── Ensure Docker is installed ──
if ! command -v docker &>/dev/null; then
  echo "==> Docker not found — installing"
  sudo apt-get update -y
  sudo apt-get install -y docker.io
  sudo systemctl enable --now docker
  sudo usermod -aG docker "$USER"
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

# ── Ensure Node.js 20 is installed ──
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

# ── Ensure Nginx is installed and configured ──
if ! command -v nginx &>/dev/null; then
  echo "==> Nginx not found — installing"
  sudo apt-get update -y
  sudo apt-get install -y nginx
fi

PUBLIC_IP=$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || echo "localhost")

# Generate self-signed SSL cert if missing
CERT_DIR="/etc/ssl/veeva"
if [ ! -f "$CERT_DIR/server.crt" ]; then
  echo "==> Generating self-signed SSL certificate"
  sudo mkdir -p "$CERT_DIR"
  sudo openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$CERT_DIR/server.key" \
    -out "$CERT_DIR/server.crt" \
    -subj "/CN=$PUBLIC_IP/O=VeevaConfigurator/C=US"
fi

# Write Nginx config (HTTP redirects to HTTPS)
sudo tee /etc/nginx/sites-available/veeva-configurator > /dev/null << NGINX
server {
    listen 80;
    server_name _;
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl;
    server_name _;

    ssl_certificate     $CERT_DIR/server.crt;
    ssl_certificate_key $CERT_DIR/server.key;
    ssl_protocols       TLSv1.2 TLSv1.3;

    # Increase timeouts — LLM calls can be slow
    proxy_read_timeout    120s;
    proxy_connect_timeout  10s;
    proxy_send_timeout     30s;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_cache_bypass \$http_upgrade;
    }
}
NGINX

sudo ln -sf /etc/nginx/sites-available/veeva-configurator /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl restart nginx && sudo systemctl enable nginx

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
  pm2 start "npm run start" --name "$APP_NAME" --env production
  pm2 save
  # Register PM2 to auto-start on reboot
  sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u "$USER" --hp "$HOME" | tail -1 | sudo bash || true
fi

echo ""
echo "======================================================"
echo " App Deployed successfully!"
echo ""
echo " App URL:   https://$PUBLIC_IP"
echo "            (browser will warn about self-signed cert"
echo "             — click Advanced > Proceed to continue)"
echo ""
echo " Commands:"
echo "   pm2 status              — check if app is running"
echo "   pm2 logs $APP_NAME      — live logs"
echo "   pm2 restart $APP_NAME   — restart app"
echo "======================================================"
