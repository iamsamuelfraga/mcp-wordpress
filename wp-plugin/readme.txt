=== MCP WordPress Bridge ===
Contributors: iamsamuelfraga
Tags: mcp, seo, ai, content-marketing, headless, meta-tags, open-graph, json-ld
Requires at least: 6.0
Tested up to: 6.5
Requires PHP: 8.0
Stable tag: 1.0.0
License: MIT
License URI: https://opensource.org/licenses/MIT

Companion plugin for the mcp-wordpress MCP server. Renders SEO meta tags and exposes extended REST endpoints for AI-driven content workflows.

== Description ==

MCP WordPress Bridge is the server-side companion for [mcp-wordpress](https://github.com/iamsamuelfraga/mcp-wordpress), an open-source Model Context Protocol server that gives LLMs (Claude, GPT) structured access to your WordPress site for content creation, SEO optimization, and marketing.

This plugin does two things:

1. **Renders SEO meta tags in `<head>`** — description, Open Graph, Twitter Card, JSON-LD article schema, canonical override, per-post robots directives. Reads from `_mcp_seo_*` post meta written by the MCP server.
2. **Exposes extended REST endpoints** at `/wp-json/mcp/v1/*` for capabilities probing, theme/plugin info, permalinks, and direct SEO meta CRUD.

No UI in `wp-admin` — this plugin is operated via the MCP server (or via direct REST calls with an Application Password).

= Coexistence with other SEO plugins =

If Yoast SEO, Rank Math, AIOSEO, or SEOPress is already active, the plugin defaults to `coexist` mode (no double-rendering of meta tags). Set the constant `MCP_BRIDGE_MODE` in `wp-config.php`:

- `coexist` (default): skip rendering if another SEO plugin is detected
- `override`: always render our meta
- `disable`: don't render anything (data layer only)

== Installation ==

1. Download the latest release `.zip` from the [GitHub Releases page](https://github.com/iamsamuelfraga/mcp-wordpress/releases).
2. In `wp-admin`, go to Plugins → Add New → Upload Plugin → choose the zip.
3. Activate.
4. Create an Application Password for your admin user (Users → Profile → Application Passwords).
5. Configure the mcp-wordpress server with that Application Password.

== Frequently Asked Questions ==

= Does this plugin have a settings UI? =

No. It's operated entirely via the MCP server. The only configuration is the `MCP_BRIDGE_MODE` constant in `wp-config.php`.

= Will this conflict with Yoast or Rank Math? =

No, the default `coexist` mode detects them and skips rendering to avoid duplicate meta tags.

= What data does this plugin store? =

Only post meta with the `_mcp_seo_*` prefix. On plugin uninstall, all such meta is purged.

== Changelog ==

= 1.0.0 =
* Initial release. Head injection for description, OG, Twitter Card, canonical, robots, JSON-LD. REST endpoints under `/wp-json/mcp/v1/*`.
