#!/bin/bash
# ============================================================
# One-time EC2 setup for VeevaConfigurator
# Run as the default ubuntu user on a fresh t2.micro instance
# Ubuntu 22.04 LTS recommended
# ============================================================

set -euo pipefail

echo "==> [1/7] System update"
sudo apt-get update -y && sudo apt-get upgrade -y

# ── Swap (t2.micro only has 1 GB RAM; Next.js build needs ~1.5 GB) ──
echo "==> [2/7] Creating 2 GB swap file"
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  echo "Swap created."
else
  echo "Swap already exists, skipping."
fi

# ── Node.js 20 ──
echo "==> [3/7] Installing Node.js 20"
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v && npm -v

# ── PM2 (process manager) ──
echo "==> [4/7] Installing PM2"
sudo npm install -g pm2
pm2 startup systemd -u ubuntu --hp /home/ubuntu | tail -1 | sudo bash

# ── Docker ──
echo "==> [5/7] Installing Docker"
sudo apt-get install -y docker.io
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu
echo "NOTE: Log out and back in (or run 'newgrp docker') for Docker group to take effect."

# ── Qdrant ──
echo "==> [6/7] Starting Qdrant container"
# Run with 400 MB memory limit; persist data to ~/qdrant-data
mkdir -p "$HOME/qdrant-data"

if docker ps -a --format '{{.Names}}' | grep -q '^veeva-qdrant$'; then
  echo "Qdrant container already exists; starting if stopped."
  docker start veeva-qdrant 2>/dev/null || true
else
  docker run -d \
    --name veeva-qdrant \
    --restart unless-stopped \
    -p 6333:6333 \
    -v "$HOME/qdrant-data:/qdrant/storage" \
    -m 400m \
    qdrant/qdrant
fi

# ── Nginx reverse proxy ──
echo "==> [7/7] Configuring Nginx"
sudo apt-get install -y nginx

sudo tee /etc/nginx/sites-available/veeva-configurator > /dev/null << 'NGINX'
server {
    listen 80;
    server_name _;

    # Increase timeouts for RAG requests (LLM can be slow)
    proxy_read_timeout 120s;
    proxy_connect_timeout 10s;
    proxy_send_timeout 30s;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
    }
}
NGINX

sudo ln -sf /etc/nginx/sites-available/veeva-configurator /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl restart nginx && sudo systemctl enable nginx

echo ""
echo "======================================================"
echo " Setup complete!"
echo ""
echo " Next steps:"
echo "  1. Upload your .env.local:  scp .env.local ubuntu@<EC2-IP>:~/"
echo "  2. Run deploy:              ./deploy/deploy.sh"
echo "  3. Run ingest:              npm run ingest:linux"
echo " App will be available at:  http://<EC2-IP>"
echo "======================================================"
