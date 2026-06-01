# mcp-wordpress — Design Spec

**Status:** Draft — awaiting user review
**Date:** 2026-06-01
**Author:** Samuel Fraga
**Repository:** `iamsamuelfraga/mcp-wordpress`

## 1. Summary

`mcp-wordpress` is an open-source Model Context Protocol server that gives LLMs (Claude, GPT, etc.) structured access to a WordPress site for **content creation, SEO optimization, and marketing operations**.

It targets self-hosted WordPress (`.org`) as the primary platform, with architecture prepared to add a `WordPress.com` adapter in v2. It uses the native WordPress REST API as its only transport in v1, plus an optional companion PHP plugin (`mcp-wordpress-bridge`) that renders SEO meta tags in `<head>` and exposes extended REST endpoints.

Distribution: npm package `@iamsamuelfraga/mcp-wordpress`, MIT license. Companion plugin published as a GitHub Release `.zip` (v1) and later submitted to the WordPress.org plugin directory (v1.5).

## 2. Goals and non-goals

### Goals (v1)
- Provide 33 MCP tools across 8 categories covering content CRUD, SEO meta, SEO analysis, taxonomies, media, search, bulk operations, and system introspection.
- Authenticate using WordPress Application Passwords (native since WP 5.6, the modern standard).
- Render proper SEO meta (description, OG, Twitter Card, JSON-LD, canonical, robots) via a minimal companion plugin, with auto-fallback to detected Yoast/RankMath when the companion is not installed.
- Computed SEO analytics (readability, keyword density, heading lint, internal-link suggestions) implemented in the MCP itself — no plugin dependency.
- Safety model: three modes (`read-only` / `safe` / `full`), confirm tokens for destructive ops, mandatory dry-run for bulk operations, local audit log.
- Single-site per MCP instance (matches operational pattern of `mcp-pipedrive`).
- TypeScript / Node ≥22 with the same engineering quality bar as `mcp-pipedrive`: Zod validation, Bottleneck rate limiting, retry with exponential backoff, multi-level cache, Winston structured logging, Vitest tests, semantic-release.

### Non-goals (v1)
- Block builder / Gutenberg block markup generation (deferred to v1.5).
- ACF read/write (v1.5).
- WooCommerce, Multisite, WPGraphQL, FSE / theme.json edits (v2).
- WordPress.com support (v2, architecture prepared).
- WP-CLI adapter (v2, optional).
- Page builder (Elementor/Divi/Beaver Builder/WPBakery) content editing — detected and warned but not supported.
- Multi-site management in a single MCP instance (v2).
- Schema.org advanced types beyond Article + BreadcrumbList (FAQ, Product, HowTo, Recipe → v2).

## 3. High-level architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                      Claude / LLM client                        │
└───────────────────────────────┬─────────────────────────────────┘
                                │ MCP protocol (stdio)
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│              mcp-wordpress (TypeScript / Node ≥22)              │
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐   │
│  │  Tools layer │  │   Analyzers  │  │   SEO Provider       │   │
│  │  (~30 tools) │  │  (pure fns)  │  │   abstraction        │   │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────┘   │
│         └─────────────────┴─────────────────────┘               │
│                           │                                     │
│  ┌────────────────────────▼───────────────────────────────┐     │
│  │   WPClient  (REST wrapper, rate limit, retry, cache,   │     │
│  │              mode enforcement, audit log)              │     │
│  └────────────────────────┬───────────────────────────────┘     │
└───────────────────────────┼─────────────────────────────────────┘
                            │ HTTPS + Application Password
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                   WordPress site (self-hosted)                  │
│  ┌────────────────────────┐    ┌────────────────────────────┐   │
│  │  Core WP REST API v2   │    │  MCP Bridge (PHP plugin)   │   │
│  │  /wp-json/wp/v2/*      │    │  /wp-json/mcp/v1/*         │   │
│  └────────────────────────┘    └────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

### Layers

| Layer | Responsibility |
|---|---|
| **Tools** | One file per tool. Zod schema + handler. Naming `wp_<resource>_<action>`. |
| **Analyzers** | Pure functions for content analysis (readability, keywords, headings, internal-link suggester). No I/O. 100% unit-testable. |
| **SEO Provider** | Interface with implementations: `MCPBridgeProvider`, `YoastProvider`, `RankMathProvider`, `NullProvider`. Auto-detected at startup or forced via `SEO_PROVIDER` env var. |
| **WPClient** | REST wrapper. Owns auth, rate limit (Bottleneck), retry, cache (in-memory LRU + TTL), mode guard, audit log, structured logging. |
| **Companion plugin** | PHP plugin installed on the target WP. Renders meta tags in `<head>` and exposes `/wp-json/mcp/v1/*` endpoints. |

## 4. Configuration

All configuration via environment variables (compatible with `claude_desktop_config.json` `env` block).

| Variable | Required | Default | Description |
|---|---|---|---|
| `WP_URL` | yes | — | Base URL of the WordPress site, no trailing slash |
| `WP_USER` | yes | — | WP username with sufficient capabilities |
| `WP_APP_PASSWORD` | yes | — | Application Password, formatted as 6 groups of 4 chars separated by spaces |
| `MODE` | no | `safe` | `read-only` \| `safe` \| `full` |
| `TOOLSETS` | no | all | Comma-separated category names: `posts,pages,media,taxonomies,search,seo,bulk,system` |
| `RATE_LIMIT_RPS` | no | `10` | Requests per second cap |
| `CACHE_TTL_SECONDS` | no | `300` | In-memory cache TTL |
| `LOG_LEVEL` | no | `info` | `debug` \| `info` \| `warn` \| `error` |
| `AUDIT_LOG_PATH` | no | `~/.local/state/mcp-wordpress/audit.log` | JSON Lines file for write operations |
| `SEO_PROVIDER` | no | `auto` | `auto` \| `bridge` \| `yoast` \| `rankmath` \| `null` |
| `TIMEOUT_MS` | no | `30000` | Per-request timeout |

## 5. Safety model

### Mode tiers

| Mode | Allowed operations |
|---|---|
| `read-only` | Read tools only |
| `safe` (default) | Read + Write-safe + Publish + Delete-to-trash |
| `full` | Everything, including force-delete and bulk operations |

### Operation tiers

| Tier | Tools | Reversible | Minimum mode required |
|---|---|---|---|
| Read | list/get/search/analyze | n/a | `read-only` |
| Write-safe | create (as draft) / update / set_alt_text / upload_media | yes | `safe` |
| Publish | publish / schedule / set status to publish | yes | `safe` |
| Delete | delete (to trash) | yes (30-day trash) | `safe` |
| Hard delete | force-delete / empty-trash | no | `full` + confirm token |
| Bulk | bulk_find_replace / bulk_update_seo | no (in aggregate) | `full` + dry-run + confirm token |

### Confirm tokens

Destructive ops require a deterministic confirm token in their params so the LLM cannot accidentally invoke them:

```typescript
wp_posts_delete({ id: 123, force: true, confirm: "DELETE_PERMANENTLY_123" })
wp_bulk_find_replace({ find, replace, dry_run: false, confirm: "I_HAVE_A_BACKUP" })
```

### Dry-run for bulk

All bulk tools accept `dry_run: boolean`. When true (default), the operation runs read-only and returns a preview of the changes plus the affected entity count.

### Audit log

Every write operation appends a JSON line to `AUDIT_LOG_PATH`. Format:

```json
{"ts":"2026-06-01T12:34:56Z","tool":"wp_posts_create","mode":"safe","params":{"title":"...","status":"draft"},"result":{"ok":true,"id":123},"duration_ms":487,"request_id":"r_abc123"}
```

Reads are not audited (volume control).

## 6. Tool catalog (v1)

### posts (8)
- `wp_posts_list` — read-only
- `wp_posts_get` — read-only
- `wp_posts_create` — safe (default status: draft)
- `wp_posts_update` — safe
- `wp_posts_publish` — safe
- `wp_posts_schedule` — safe
- `wp_posts_delete` — safe (to trash); `force=true` requires `full` + confirm token
- `wp_posts_get_revisions` — read-only

### pages (5)
- `wp_pages_list`, `wp_pages_get` — read-only
- `wp_pages_create`, `wp_pages_update`, `wp_pages_delete` — safe

### media (4)
- `wp_media_list` — read-only
- `wp_media_upload` — safe (URL or base64 inline)
- `wp_media_set_alt_text` — safe
- `wp_media_delete` — `full` (no trash for media)

### taxonomies (5)
- `wp_taxonomies_list_categories`, `wp_taxonomies_list_tags` — read-only
- `wp_taxonomies_create_category`, `wp_taxonomies_create_tag`, `wp_taxonomies_assign_to_post` — safe

### search (1)
- `wp_search_posts` — read-only

### seo (5)
- `wp_seo_get_meta` — read-only
- `wp_seo_set_meta` — safe (title, description, OG, Twitter, canonical, robots, JSON-LD Article)
- `wp_seo_analyze_post` — read-only (readability + keywords + headings + length + internal-link audit)
- `wp_seo_suggest_internal_links` — read-only
- `wp_seo_detect_provider` — read-only

### bulk (2)
- `wp_bulk_find_replace` — `full`, dry-run mandatory, confirm token
- `wp_bulk_update_seo` — `full`, dry-run mandatory, confirm token

### system (3)
- `wp_health_check` — read-only
- `wp_get_site_info` — read-only
- `wp_detect_page_builder` — read-only (warns if Elementor/Divi/Beaver/WPBakery present)

Total: **33 tools**.

## 7. Tool I/O contract

All tools return:

```typescript
type ToolResponse<T> =
  | { ok: true; data: T; meta?: { cached?: boolean; request_id: string; duration_ms: number; warnings?: string[] } }
  | { ok: false; error: { code: ErrorCode; message: string; details?: unknown; request_id: string } };

type ErrorCode =
  | 'auth_failed'
  | 'not_found'
  | 'forbidden'
  | 'rate_limited'
  | 'validation'
  | 'wp_rest_error'
  | 'mode_blocked'
  | 'confirm_required'
  | 'timeout'
  | 'network';
```

Error messages must be actionable. Example:
- `auth_failed` → `"Authentication failed. Verify WP_USER and that WP_APP_PASSWORD is formatted as 6 groups of 4 characters separated by spaces."`
- `wp_rest_error` with `rest_no_route` → `"REST API not found at /wp-json. Check that the WordPress permalink structure is not set to 'Plain'."`

## 8. SEO Provider abstraction

```typescript
interface SEOProvider {
  readonly name: 'bridge' | 'yoast' | 'rankmath' | 'null';
  detect(): Promise<boolean>;
  getMeta(postId: number): Promise<SEOMeta>;
  setMeta(postId: number, meta: Partial<SEOMeta>): Promise<void>;
  capabilities(): SEOCapabilities;
}

type SEOMeta = {
  title?: string;
  description?: string;
  og_title?: string;
  og_description?: string;
  og_image?: string | number; // URL or media ID
  og_type?: 'article' | 'website';
  twitter_card?: 'summary' | 'summary_large_image';
  canonical?: string;
  robots?: { noindex?: boolean; nofollow?: boolean; noarchive?: boolean; nosnippet?: boolean };
  json_ld_article?: Record<string, unknown>;
  focus_keyword?: string;
};

type SEOCapabilities = {
  supports_json_ld: boolean;
  supports_robots_per_post: boolean;
  supports_canonical_override: boolean;
  supports_breadcrumbs: boolean;
  notes: string[];
};
```

### Detection order

1. If `SEO_PROVIDER` is set explicitly (not `auto`), use that.
2. Probe `/wp-json/mcp/v1/info` → if present, use `MCPBridgeProvider`.
3. Probe `/wp-json/yoast/v1/*` → if present, use `YoastProvider`.
4. Probe `/wp-json/rankmath/v1/*` → if present, use `RankMathProvider`.
5. Fallback to `NullProvider` (writes go to generic `post_meta` with `_mcp_seo_*` keys; warning surfaced that nothing will render).

## 9. Analyzers (computed in MCP)

- **readability** — Flesch Reading Ease + Flesch-Kincaid Grade Level. Sentence and word segmentation aware of Spanish, English, and Portuguese as v1 languages. Other languages fall back to English heuristics with a warning.
- **keywords** — token frequency, density (%), top-N keywords excluding stopwords. Stopword lists for ES/EN/PT.
- **headings** — parses HTML, builds heading tree, lints: missing H1, multiple H1s, skipped levels, empty headings.
- **internalLinks** — for a given keyword or post ID, queries published posts on the same WP for related content using full-text search, ranks candidates by title/content match, returns up to 10 with suggested anchor text.

All analyzers are pure functions of input HTML/text + site context. No I/O inside. They consume data fetched by tools.

## 10. Companion plugin (`mcp-wordpress-bridge`)

### Repository layout

```
wp-plugin/
├── mcp-wordpress-bridge.php       # Bootstrap, plugin header
├── readme.txt                      # WordPress.org format
├── uninstall.php                   # Clean up our meta on uninstall
├── includes/
│   ├── class-rest-controller.php  # Registers /wp-json/mcp/v1/*
│   ├── class-head-injection.php   # wp_head hook
│   ├── class-seo-meta.php         # post_meta wrapper for _mcp_seo_* keys
│   └── class-capabilities.php     # Probe + info endpoint
└── languages/
    └── mcp-wordpress-bridge.pot
```

### Plugin header

```php
<?php
/**
 * Plugin Name: MCP WordPress Bridge
 * Plugin URI:  https://github.com/iamsamuelfraga/mcp-wordpress
 * Description: Companion plugin for mcp-wordpress. Renders SEO meta tags (description, OG, Twitter, JSON-LD, robots) in <head> and exposes extended REST endpoints.
 * Version:     1.0.0
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author:      Samuel Fraga
 * License:     MIT
 * Text Domain: mcp-wordpress-bridge
 */
```

### Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/wp-json/mcp/v1/info` | Plugin version, capabilities, WP/PHP versions, detected SEO plugins |
| `GET` | `/wp-json/mcp/v1/seo/{post_id}` | Get our SEO meta for a post |
| `POST` | `/wp-json/mcp/v1/seo/{post_id}` | Set SEO meta (server-side validation) |
| `DELETE` | `/wp-json/mcp/v1/seo/{post_id}` | Clear our SEO meta |
| `GET` | `/wp-json/mcp/v1/plugins` | List active plugins (filtered to SEO-relevant) |
| `GET` | `/wp-json/mcp/v1/theme` | Active theme info (name, version, `is_block_theme`) |
| `GET` | `/wp-json/mcp/v1/permalinks` | Read-only permalink structure |
| `GET` | `/wp-json/mcp/v1/health` | Health check |

All endpoints require `manage_options` capability and authenticate via Application Password.

### Meta keys

Prefixed `_mcp_seo_*` to avoid collisions:

- `_mcp_seo_title`
- `_mcp_seo_description`
- `_mcp_seo_og_title`
- `_mcp_seo_og_description`
- `_mcp_seo_og_image`
- `_mcp_seo_og_type`
- `_mcp_seo_twitter_card`
- `_mcp_seo_canonical`
- `_mcp_seo_robots` (JSON)
- `_mcp_seo_json_ld_article` (JSON)
- `_mcp_seo_focus_keyword` (informational)

All registered via `register_post_meta` with `show_in_rest = true` so they are also accessible through the core REST endpoint.

### Head injection

`add_action('wp_head', [HeadInjection::class, 'render'], 1)` on singular views only. Outputs:

1. `<meta name="description">` if set
2. `<meta property="og:*">` family if set
3. `<meta name="twitter:*">` family if set
4. `<meta name="robots">` if set (overrides core if needed)
5. `<link rel="canonical">` if our override set (otherwise core's default stays)
6. `<script type="application/ld+json">` if `_mcp_seo_json_ld_article` set

### Coexistence with other SEO plugins

`MCP_BRIDGE_MODE` constant in `wp-config.php` (default: `coexist`):

- `coexist` — bridge only emits meta that the other active SEO plugin is NOT emitting.
- `override` — bridge takes priority.
- `disable` — bridge does not render anything (data layer only).

## 11. Reliability

### Rate limiting

Bottleneck with reservoir refill: 10 RPS average, 100 burst, max 5 concurrent. Configurable via `RATE_LIMIT_RPS`.

### Retry

- **When:** HTTP `429` (rate limited) or `5xx` (server error).
- **What:** idempotent methods only — `GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`. `POST` is retried **only** when the tool explicitly opts in (e.g., `wp_media_upload` is not retried; idempotent updates like `wp_posts_update` use `PUT` internally and are retried).
- **How:** three attempts maximum, exponential backoff `1s → 2s → 4s` with ±20% jitter.

### Caching

In-memory LRU with TTL. Key: `path + sorted(query_params) + auth_user`. Default TTL 300s. Writes to a resource invalidate that resource's cache key plus listing endpoints for the same resource. `cache: { enabled: false }` per-tool param to bypass.

## 12. Repository structure

Single repo, simple layout (Option A from the brainstorming):

```
mcp-wordpress/
├── src/
│   ├── index.ts                  # MCP server bootstrap
│   ├── client/
│   │   ├── wp-client.ts
│   │   ├── rate-limiter.ts
│   │   ├── retry.ts
│   │   ├── cache.ts
│   │   └── mode-guard.ts
│   ├── seo/
│   │   ├── provider.ts           # interface
│   │   ├── bridge-provider.ts
│   │   ├── yoast-provider.ts
│   │   ├── rankmath-provider.ts
│   │   └── null-provider.ts
│   ├── analyzers/
│   │   ├── readability.ts
│   │   ├── keywords.ts
│   │   ├── headings.ts
│   │   └── internal-links.ts
│   ├── tools/
│   │   ├── posts/
│   │   ├── pages/
│   │   ├── media/
│   │   ├── taxonomies/
│   │   ├── search/
│   │   ├── seo/
│   │   ├── bulk/
│   │   └── system/
│   ├── lib/
│   │   ├── logger.ts             # winston
│   │   ├── audit.ts
│   │   ├── errors.ts
│   │   └── format.ts
│   └── types/
├── tests/
│   ├── unit/
│   └── integration/              # docker-compose against real WP
├── wp-plugin/                    # PHP companion plugin
│   ├── mcp-wordpress-bridge.php
│   ├── readme.txt
│   ├── uninstall.php
│   ├── includes/
│   └── languages/
├── docs/
│   ├── CONFIGURATION.md
│   ├── TOOLS.md
│   ├── COMPANION_PLUGIN.md
│   ├── SECURITY.md
│   ├── CONTRIBUTING.md
│   └── superpowers/
│       └── specs/
├── examples/
│   └── workflow-blog-post.md     # end-to-end demo
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── release.yml
│       └── plugin-release.yml
├── package.json
├── tsconfig.json
├── eslint.config.js
├── .prettierrc
├── .releaserc.json
├── vitest.config.ts
├── README.md
└── LICENSE
```

## 13. Testing strategy

| Layer | Tool | Target |
|---|---|---|
| Analyzers | Vitest unit | ≥95% coverage (pure functions, no excuse) |
| Schemas | Vitest unit | ≥90% (zod parse failure cases included) |
| WPClient + cache + retry + mode guard | Vitest unit with mocked fetch | ≥85% |
| Tools | Vitest integration against real WP in Docker | smoke tests of happy path + a few errors per tool |
| Companion plugin | PHPUnit (basic) + integration via Docker | endpoint contracts |

`docker-compose.test.yml` provisions:
- `wordpress:6.x-apache`
- `mysql:8`
- pre-installs the companion plugin via volume mount
- creates an Application Password via WP-CLI seed script
- exposes WP at `http://localhost:8080`

CI runs both unit and integration on every PR.

## 14. CI/CD

Three GitHub Actions workflows:

- **`ci.yml`** — lint, type-check, unit tests, integration tests with Docker WP. Runs on every PR and push.
- **`release.yml`** — semantic-release. On push to `main` it determines next version from conventional commits, generates changelog, publishes to npm, creates GitHub Release. Same setup as `mcp-pipedrive`.
- **`plugin-release.yml`** — when `wp-plugin/**` changes on `main`, packages the plugin as `mcp-wordpress-bridge-vX.Y.Z.zip` and attaches it to a GitHub Release. v1.5 will add submission to WordPress.org plugin directory.

## 15. Distribution

- **MCP server:** npm `@iamsamuelfraga/mcp-wordpress`
- **Companion plugin (v1):** GitHub Releases — users download `.zip` and upload via WP Admin → Plugins → Add New → Upload
- **Companion plugin (v1.5):** WordPress.org plugin directory after their review process (~2 weeks)
- **License:** MIT for both

## 16. Out-of-scope (revisit in v1.5+)

| Capability | Target version |
|---|---|
| Gutenberg block builder helpers | v1.5 |
| ACF (Advanced Custom Fields) read/write | v1.5 |
| Sitemap inspection + GSC submission | v1.5 |
| Broken-links audit | v1.5 |
| Content cannibalization detection | v1.5 |
| Hreflang | v1.5 |
| Redirects manager (via companion) | v1.5 |
| Comments moderation | v1.5 |
| Users / authors management | v1.5 |
| WooCommerce basic | v1.5 |
| CPT generic CRUD | v1.5 |
| MCP Resources (read-only data exposed as resources) | v1.5 if usage demands |
| MCP Prompts (guided workflows) | v1.5 if usage demands |
| WordPress.com adapter | v2 |
| WP-CLI adapter (optional, requires SSH) | v2 |
| Multisite | v2 |
| FSE / theme.json edits | v2 |
| WPGraphQL alternative transport | v2 |
| Schema.org advanced types (FAQ, Product, HowTo, Recipe) | v2 |
| Multi-site per MCP instance | v2 |

## 17. Open risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| WP sites with permalinks set to "Plain" → REST not accessible at `/wp-json/wp/v2/*` | Medium | High | Detect on health check, return actionable error |
| User has page builder (Elementor/Divi) — `post_content` empty | Medium | Medium | `wp_detect_page_builder` warns at connect; content tools document limitation |
| Application Password format inconsistencies (spaces vs no spaces, copy-paste from admin includes hidden chars) | High | Low | Schema normalizes; helpful error message |
| Hosts that block REST API or rate-limit aggressively (WP Engine, some shared hosting) | Medium | Medium | Configurable RPS, exponential backoff, surface server-side rate-limit headers |
| User installs only the npm package and skips the companion plugin → SEO meta written but not rendered | High | Medium | `wp_health_check` warns; `wp_seo_set_meta` returns warning when provider is `null` |
| Yoast or RankMath REST endpoints change between major versions | Low | Medium | Pin to documented endpoints; integration tests against several Yoast versions; companion plugin always a working fallback |
| LLM passes wrong post ID and deletes the wrong post | Medium | High | Default delete goes to trash (recoverable). Hard delete requires `MODE=full` + per-ID confirm token |
| Bulk find/replace corrupts content | Medium | High | Dry-run mandatory; sample preview before apply; confirm token; audit log |

## 18. Success criteria for v1 release

- All 33 tools implemented and documented.
- Integration tests pass against WP 6.4+, 6.5+, and current latest.
- Companion plugin works on default WP install (no other SEO plugin) and coexists with Yoast and RankMath without double-rendering meta tags.
- README + docs sufficient for a new user to set up in <10 minutes.
- npm package published, GitHub release with companion plugin `.zip` attached.
- Demo script under `examples/` runs end-to-end against a fresh WP install.

## 19. References

- WordPress REST API Handbook: https://developer.wordpress.org/rest-api/
- Application Passwords: https://wordpress.org/documentation/article/application-passwords/
- Native sitemap (WP 5.5+): https://make.wordpress.org/core/2020/07/22/new-xml-sitemaps-functionality-in-wordpress-5-5/
- Model Context Protocol: https://modelcontextprotocol.io
- `mcp-pipedrive` reference implementation: https://github.com/iamsamuelfraga/mcp-pipedrive
- Yoast REST API: https://developer.yoast.com/customization/apis/rest-api/
- Rank Math REST API: https://rankmath.com/kb/rank-math-rest-api/
