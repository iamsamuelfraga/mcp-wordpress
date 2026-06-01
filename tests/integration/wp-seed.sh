#!/usr/bin/env bash
set -euo pipefail

WP_URL="${WP_URL:-http://localhost:8080}"
WP_ADMIN_USER="${WP_ADMIN_USER:-admin}"
WP_ADMIN_PASS="${WP_ADMIN_PASS:-admin}"
WP_ADMIN_EMAIL="${WP_ADMIN_EMAIL:-admin@example.com}"

echo "Waiting for WP to be reachable at $WP_URL..."
for i in {1..60}; do
  if curl -sf "$WP_URL/wp-login.php" > /dev/null; then break; fi
  sleep 1
done

# Install WordPress core (idempotent)
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp core install \
    --url="$WP_URL" \
    --title="MCP Test Site" \
    --admin_user="$WP_ADMIN_USER" \
    --admin_password="$WP_ADMIN_PASS" \
    --admin_email="$WP_ADMIN_EMAIL" \
    --skip-email || true

# Set permalinks to /%postname%/ so REST routes work
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp rewrite structure '/%postname%/' --hard

# Create an Application Password and emit it on stdout (JSON line)
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp user application-password create "$WP_ADMIN_USER" "mcp-integration-test" --porcelain
