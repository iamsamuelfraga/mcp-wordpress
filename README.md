# mcp-wordpress

> Model Context Protocol server for WordPress — content, SEO and marketing automation

Work in progress. See `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` for the design.

## Integration tests (Docker)

```bash
# 1. Start the Dockerized WordPress
docker compose -f docker-compose.test.yml up -d

# 2. Seed WP and capture an Application Password (printed on stdout)
APP_PASSWORD=$(./tests/integration/wp-seed.sh)

# 3. Run integration tests
WP_URL=http://localhost:8080 \
WP_USER=admin \
WP_APP_PASSWORD="$APP_PASSWORD" \
npm run test:integration

# 4. Tear down
docker compose -f docker-compose.test.yml down -v
```
