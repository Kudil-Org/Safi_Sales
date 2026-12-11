# AWS EC2 Deployment Guide (Ubuntu 24.04)

Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

## 1. EC2 Security Group
Allow inbound TCP ports:
- `22` (SSH, from your IP)
- `80` and `443` (HTTP/HTTPS, if terminating TLS on EC2 with Caddy/Nginx; or `3000` from an ALB if using an Application Load Balancer)

## 2. Install Node.js 22 & Caddy on EC2
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git caddy
node -v   # confirm v22.x
```

## 3. Clone & Configure `/opt/safi-sales`
```bash
sudo mkdir -p /opt/safi-sales
sudo chown "$USER":"$USER" /opt/safi-sales
git clone <YOUR_LOTUS_GIT_REPO_URL> /opt/safi-sales
cd /opt/safi-sales
cp .env.example .env
```

Edit `/opt/safi-sales/.env` with your production values:
- `NODE_ENV=production`
- `AUTH_MODE=supabase`
- `HOST=127.0.0.1`
- `PORT=3000`
- `PUBLIC_SERVICE_URL=https://<your-domain>`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `GATEWAY_URL`, `CALNODE_BOOKING_URL`, `CALNODE_TOKEN`
- `CLICKHOUSE_URL`, `CLICKHOUSE_USERNAME`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_DATABASE`
- `WINDMILL_RUN_TOKEN`
- `LITELLM_BASE_URL`, `LITELLM_API_KEY`, `LITELLM_MODEL=standard`
- Set `ALLOW_TEST_CLOCK=true` only while running live A13–A16 / Proof clock checks, then set `false`.

## 4. Build (with Vite client env vars)
Vite bakes `VITE_*` variables into `apps/workshop/dist` at build time:
```bash
set -a && source .env && set +a
export VITE_SUPABASE_URL="$SUPABASE_URL"
export VITE_SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY"
export VITE_LITELLM_CONFIGURED=true

npm ci
npm run build
```

## 5. Start Service with systemd & HTTPS with Caddy
```bash
sudo cp deploy/ec2/safi-sales.service /etc/systemd/system/safi-sales.service
sudo systemctl daemon-reload
sudo systemctl enable --now safi-sales
sudo systemctl status safi-sales
```

Update `sales.example.com` in `deploy/ec2/Caddyfile` to your domain, then:
```bash
sudo cp deploy/ec2/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## 6. Verify
```bash
curl -fsS https://<your-domain>/api/health
```
Expected: `{"status":"ok","service":"safi-sales"}`.
