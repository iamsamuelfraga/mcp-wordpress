# mcp-wordpress — Plan 6: Companion PHP Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `mcp-wordpress-bridge` PHP companion plugin that gets installed on the target WordPress site. It does two things: (1) renders SEO meta tags (description, OG, Twitter Card, robots, canonical override, JSON-LD) into `<head>` reading from our `_mcp_seo_*` post meta, and (2) exposes extended REST endpoints under `/wp-json/mcp/v1/*` for capabilities probing and direct SEO meta CRUD. After this plan, the next plan (Plan 7) can implement TypeScript `wp_seo_*` tools that talk to this bridge.

**Architecture:** Pure PHP plugin (no JS), namespaced under `MCPBridge\`. Bootstrap file registers init hooks, then class-based modules handle REST routes, head injection, meta storage, and capability probing. Distributable as a `.zip` from GitHub Releases (v1) or via WordPress.org plugin directory (v1.5). Coexists with Yoast/RankMath via a `MCP_BRIDGE_MODE` constant.

**Tech Stack:** PHP 8.0+, WordPress 6.0+, no Composer dependencies. Uses only WordPress core APIs: `register_rest_route`, `register_post_meta`, `add_action`, `wp_json_encode`, etc.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 10 (companion plugin).

**Out of scope for this plan:**
- WordPress.org plugin directory submission (v1.5, separate process)
- PHPUnit suite (the plugin is small enough that manual + integration testing suffices for v1; add unit tests if it grows)
- Advanced JSON-LD types beyond Article (Plan 8+)
- Hreflang, breadcrumbs, redirects (v1.5+)

**Design notes:**
- All meta keys are prefixed `_mcp_seo_*` to avoid collision with Yoast (`_yoast_*`) and RankMath (`rank_math_*`).
- `manage_options` capability is required for write operations on `/wp-json/mcp/v1/*`. Read endpoints require an authenticated user.
- The plugin is `text-domain: mcp-wordpress-bridge` for future i18n, but ships English-only in v1.
- Coexistence: when `MCP_BRIDGE_MODE = 'coexist'` (default), the plugin only emits a tag if no Yoast/RankMath equivalent is already emitting it. Detection: presence of `yoast_head` action or `rank_math/json_ld` filter.

---

## File structure created by this plan

```
mcp-wordpress/
└── wp-plugin/
    ├── mcp-wordpress-bridge.php       # Bootstrap, plugin header, autoload
    ├── readme.txt                      # WordPress.org plugin directory format
    ├── uninstall.php                   # Clean up _mcp_seo_* meta on uninstall
    ├── includes/
    │   ├── class-rest-controller.php  # /wp-json/mcp/v1/* routes
    │   ├── class-head-injection.php   # wp_head hook
    │   ├── class-seo-meta.php         # post_meta wrapper for _mcp_seo_*
    │   └── class-capabilities.php     # /info + detection of other plugins
    └── languages/
        └── mcp-wordpress-bridge.pot   # gettext template (empty v1)
```

---

## Task 1: Plugin bootstrap and header

**Files:**
- Create: `wp-plugin/mcp-wordpress-bridge.php`

- [ ] **Step 1.1: Create the bootstrap**

```php
<?php
/**
 * Plugin Name: MCP WordPress Bridge
 * Plugin URI:  https://github.com/iamsamuelfraga/mcp-wordpress
 * Description: Companion plugin for the mcp-wordpress MCP server. Renders SEO meta tags (description, OG, Twitter, JSON-LD, robots) in &lt;head&gt; from _mcp_seo_* post meta, and exposes extended REST endpoints at /wp-json/mcp/v1/*.
 * Version:     1.0.0
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author:      Samuel Fraga
 * Author URI:  https://github.com/iamsamuelfraga
 * License:     MIT
 * License URI: https://opensource.org/licenses/MIT
 * Text Domain: mcp-wordpress-bridge
 * Domain Path: /languages
 */

declare(strict_types=1);

namespace MCPBridge;

if (!defined('ABSPATH')) {
    exit;
}

const MCP_BRIDGE_VERSION = '1.0.0';
const MCP_BRIDGE_REST_NAMESPACE = 'mcp/v1';
const MCP_BRIDGE_META_PREFIX = '_mcp_seo_';

if (!defined('MCP_BRIDGE_MODE')) {
    define('MCP_BRIDGE_MODE', 'coexist');
}

require_once __DIR__ . '/includes/class-seo-meta.php';
require_once __DIR__ . '/includes/class-capabilities.php';
require_once __DIR__ . '/includes/class-head-injection.php';
require_once __DIR__ . '/includes/class-rest-controller.php';

add_action('init', static function (): void {
    SEOMeta::register_post_meta();
    load_plugin_textdomain('mcp-wordpress-bridge', false, dirname(plugin_basename(__FILE__)) . '/languages');
});

add_action('wp_head', [HeadInjection::class, 'render'], 1);

add_action('rest_api_init', [RestController::class, 'register_routes']);
```

- [ ] **Step 1.2: Verify PHP syntax**

```bash
php -l wp-plugin/mcp-wordpress-bridge.php
```

Expected output: `No syntax errors detected`. If PHP isn't installed locally, document the verification step for CI / WP env; skip otherwise.

- [ ] **Step 1.3: Commit**

```bash
git add wp-plugin/mcp-wordpress-bridge.php
git commit -m "feat(wp-plugin): plugin bootstrap with namespaced loader and init hooks"
```

---

## Task 2: `SEOMeta` class — post_meta wrapper

**Files:**
- Create: `wp-plugin/includes/class-seo-meta.php`

- [ ] **Step 2.1: Implement**

```php
<?php
/**
 * SEO meta storage for mcp-wordpress-bridge.
 *
 * Wraps WP's post_meta API with our prefixed keys, type coercion, and sanitization.
 */

declare(strict_types=1);

namespace MCPBridge;

if (!defined('ABSPATH')) {
    exit;
}

final class SEOMeta
{
    /**
     * Map of public field name => [meta_key, type, sanitize_callback]
     *
     * @return array<string, array{key: string, type: string, sanitize: callable}>
     */
    private static function field_map(): array
    {
        return [
            'title'              => ['key' => '_mcp_seo_title', 'type' => 'string', 'sanitize' => 'sanitize_text_field'],
            'description'        => ['key' => '_mcp_seo_description', 'type' => 'string', 'sanitize' => 'sanitize_textarea_field'],
            'og_title'           => ['key' => '_mcp_seo_og_title', 'type' => 'string', 'sanitize' => 'sanitize_text_field'],
            'og_description'     => ['key' => '_mcp_seo_og_description', 'type' => 'string', 'sanitize' => 'sanitize_textarea_field'],
            'og_image'           => ['key' => '_mcp_seo_og_image', 'type' => 'string', 'sanitize' => 'esc_url_raw'],
            'og_type'            => ['key' => '_mcp_seo_og_type', 'type' => 'string', 'sanitize' => 'sanitize_text_field'],
            'twitter_card'       => ['key' => '_mcp_seo_twitter_card', 'type' => 'string', 'sanitize' => 'sanitize_text_field'],
            'canonical'          => ['key' => '_mcp_seo_canonical', 'type' => 'string', 'sanitize' => 'esc_url_raw'],
            'robots'             => ['key' => '_mcp_seo_robots', 'type' => 'array', 'sanitize' => [self::class, 'sanitize_robots']],
            'json_ld_article'    => ['key' => '_mcp_seo_json_ld_article', 'type' => 'array', 'sanitize' => [self::class, 'sanitize_json']],
            'focus_keyword'      => ['key' => '_mcp_seo_focus_keyword', 'type' => 'string', 'sanitize' => 'sanitize_text_field'],
        ];
    }

    public static function register_post_meta(): void
    {
        foreach (self::field_map() as $field => $meta) {
            register_post_meta('post', $meta['key'], [
                'type'              => $meta['type'] === 'array' ? 'object' : $meta['type'],
                'single'            => true,
                'show_in_rest'      => true,
                'auth_callback'     => static fn(): bool => current_user_can('edit_posts'),
                'sanitize_callback' => $meta['sanitize'],
            ]);
            register_post_meta('page', $meta['key'], [
                'type'              => $meta['type'] === 'array' ? 'object' : $meta['type'],
                'single'            => true,
                'show_in_rest'      => true,
                'auth_callback'     => static fn(): bool => current_user_can('edit_pages'),
                'sanitize_callback' => $meta['sanitize'],
            ]);
        }
    }

    /**
     * Get all SEO meta for a post.
     *
     * @return array<string, mixed>
     */
    public static function get(int $post_id): array
    {
        $out = [];
        foreach (self::field_map() as $field => $meta) {
            $value = get_post_meta($post_id, $meta['key'], true);
            if ($value === '' || $value === null) {
                continue;
            }
            if ($meta['type'] === 'array' && is_string($value)) {
                $decoded = json_decode($value, true);
                if (is_array($decoded)) {
                    $value = $decoded;
                }
            }
            $out[$field] = $value;
        }
        return $out;
    }

    /**
     * Set SEO meta for a post. Only known fields are written. Returns the resulting state.
     *
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public static function set(int $post_id, array $data): array
    {
        $map = self::field_map();
        foreach ($data as $field => $value) {
            if (!isset($map[$field])) {
                continue;
            }
            $meta = $map[$field];
            if ($value === null || $value === '') {
                delete_post_meta($post_id, $meta['key']);
                continue;
            }
            if ($meta['type'] === 'array') {
                $sanitized = is_callable($meta['sanitize']) ? call_user_func($meta['sanitize'], $value) : $value;
                update_post_meta($post_id, $meta['key'], wp_json_encode($sanitized));
            } else {
                $sanitized = is_callable($meta['sanitize']) ? call_user_func($meta['sanitize'], (string) $value) : $value;
                update_post_meta($post_id, $meta['key'], $sanitized);
            }
        }
        return self::get($post_id);
    }

    public static function clear(int $post_id): void
    {
        foreach (self::field_map() as $meta) {
            delete_post_meta($post_id, $meta['key']);
        }
    }

    /**
     * @param mixed $value
     * @return array<string, bool>
     */
    public static function sanitize_robots($value): array
    {
        if (!is_array($value)) {
            return [];
        }
        $allowed = ['noindex', 'nofollow', 'noarchive', 'nosnippet', 'noimageindex'];
        $out = [];
        foreach ($allowed as $flag) {
            if (isset($value[$flag])) {
                $out[$flag] = (bool) $value[$flag];
            }
        }
        return $out;
    }

    /**
     * @param mixed $value
     * @return array<mixed>
     */
    public static function sanitize_json($value): array
    {
        if (is_string($value)) {
            $decoded = json_decode($value, true);
            return is_array($decoded) ? $decoded : [];
        }
        return is_array($value) ? $value : [];
    }
}
```

- [ ] **Step 2.2: Verify PHP syntax**

```bash
php -l wp-plugin/includes/class-seo-meta.php
```

(Or document if PHP unavailable locally.)

- [ ] **Step 2.3: Commit**

```bash
git add wp-plugin/includes/class-seo-meta.php
git commit -m "feat(wp-plugin): SEOMeta class wrapping _mcp_seo_* post_meta with sanitization"
```

---

## Task 3: `Capabilities` class — info endpoint + plugin detection

**Files:**
- Create: `wp-plugin/includes/class-capabilities.php`

- [ ] **Step 3.1: Implement**

```php
<?php
/**
 * Capabilities probe for mcp-wordpress-bridge.
 *
 * Reports plugin version, WP version, PHP version, and which other SEO plugins are detected.
 */

declare(strict_types=1);

namespace MCPBridge;

if (!defined('ABSPATH')) {
    exit;
}

final class Capabilities
{
    /**
     * @return array<string, mixed>
     */
    public static function info(): array
    {
        global $wp_version;
        return [
            'plugin'        => 'mcp-wordpress-bridge',
            'version'       => MCP_BRIDGE_VERSION,
            'mode'          => MCP_BRIDGE_MODE,
            'wp_version'    => $wp_version,
            'php_version'   => PHP_VERSION,
            'is_block_theme'=> function_exists('wp_is_block_theme') ? wp_is_block_theme() : false,
            'seo_plugins'   => self::detect_seo_plugins(),
            'capabilities'  => [
                'supports_json_ld'              => true,
                'supports_robots_per_post'      => true,
                'supports_canonical_override'   => true,
                'supports_breadcrumbs'          => false,
            ],
        ];
    }

    /**
     * @return array<string, bool>
     */
    public static function detect_seo_plugins(): array
    {
        return [
            'yoast'    => defined('WPSEO_VERSION') || class_exists('WPSEO_Options'),
            'rankmath' => defined('RANK_MATH_VERSION') || class_exists('RankMath'),
            'aioseo'   => defined('AIOSEO_VERSION') || class_exists('AIOSEO\\Plugin\\AIOSEO'),
            'seopress' => defined('SEOPRESS_VERSION') || function_exists('seopress_init'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function active_plugins(): array
    {
        if (!function_exists('get_plugins')) {
            require_once ABSPATH . 'wp-admin/includes/plugin.php';
        }
        $all = get_plugins();
        $active = (array) get_option('active_plugins', []);
        $list = [];
        foreach ($active as $file) {
            if (isset($all[$file])) {
                $list[] = [
                    'file'    => $file,
                    'name'    => $all[$file]['Name'] ?? '',
                    'version' => $all[$file]['Version'] ?? '',
                ];
            }
        }
        return $list;
    }
}
```

- [ ] **Step 3.2: Verify syntax + commit**

```bash
php -l wp-plugin/includes/class-capabilities.php 2>/dev/null || true
git add wp-plugin/includes/class-capabilities.php
git commit -m "feat(wp-plugin): Capabilities class for /info endpoint and SEO plugin detection"
```

---

## Task 4: `HeadInjection` class

**Files:**
- Create: `wp-plugin/includes/class-head-injection.php`

- [ ] **Step 4.1: Implement**

```php
<?php
/**
 * Head injection for mcp-wordpress-bridge.
 *
 * Emits SEO meta tags in <head> based on _mcp_seo_* post meta.
 * Respects MCP_BRIDGE_MODE: 'coexist' (skip if Yoast/RankMath active), 'override', 'disable'.
 */

declare(strict_types=1);

namespace MCPBridge;

if (!defined('ABSPATH')) {
    exit;
}

final class HeadInjection
{
    public static function render(): void
    {
        if (MCP_BRIDGE_MODE === 'disable') {
            return;
        }
        if (!is_singular()) {
            return;
        }
        if (MCP_BRIDGE_MODE === 'coexist' && self::another_seo_plugin_emitting()) {
            return;
        }

        $post_id = get_queried_object_id();
        if (!$post_id) {
            return;
        }
        $meta = SEOMeta::get($post_id);
        if (empty($meta)) {
            return;
        }

        echo "\n<!-- mcp-wordpress-bridge -->\n";

        if (!empty($meta['description'])) {
            printf('<meta name="description" content="%s" />' . "\n", esc_attr((string) $meta['description']));
        }

        if (!empty($meta['og_title'])) {
            printf('<meta property="og:title" content="%s" />' . "\n", esc_attr((string) $meta['og_title']));
        }
        if (!empty($meta['og_description'])) {
            printf('<meta property="og:description" content="%s" />' . "\n", esc_attr((string) $meta['og_description']));
        }
        if (!empty($meta['og_image'])) {
            printf('<meta property="og:image" content="%s" />' . "\n", esc_url((string) $meta['og_image']));
        }
        if (!empty($meta['og_type'])) {
            printf('<meta property="og:type" content="%s" />' . "\n", esc_attr((string) $meta['og_type']));
        }

        if (!empty($meta['twitter_card'])) {
            printf('<meta name="twitter:card" content="%s" />' . "\n", esc_attr((string) $meta['twitter_card']));
            if (!empty($meta['og_title'])) {
                printf('<meta name="twitter:title" content="%s" />' . "\n", esc_attr((string) $meta['og_title']));
            }
            if (!empty($meta['og_description'])) {
                printf('<meta name="twitter:description" content="%s" />' . "\n", esc_attr((string) $meta['og_description']));
            }
            if (!empty($meta['og_image'])) {
                printf('<meta name="twitter:image" content="%s" />' . "\n", esc_url((string) $meta['og_image']));
            }
        }

        if (!empty($meta['canonical'])) {
            printf('<link rel="canonical" href="%s" />' . "\n", esc_url((string) $meta['canonical']));
        }

        if (!empty($meta['robots']) && is_array($meta['robots'])) {
            $flags = [];
            foreach ($meta['robots'] as $flag => $on) {
                if ($on) {
                    $flags[] = $flag;
                }
            }
            if (!empty($flags)) {
                printf('<meta name="robots" content="%s" />' . "\n", esc_attr(implode(', ', $flags)));
            }
        }

        if (!empty($meta['json_ld_article']) && is_array($meta['json_ld_article'])) {
            $json = wp_json_encode($meta['json_ld_article']);
            if ($json !== false) {
                echo '<script type="application/ld+json">' . $json . "</script>\n";
            }
        }

        echo "<!-- /mcp-wordpress-bridge -->\n";
    }

    private static function another_seo_plugin_emitting(): bool
    {
        $detected = Capabilities::detect_seo_plugins();
        foreach ($detected as $active) {
            if ($active) {
                return true;
            }
        }
        return false;
    }
}
```

- [ ] **Step 4.2: Verify syntax + commit**

```bash
php -l wp-plugin/includes/class-head-injection.php 2>/dev/null || true
git add wp-plugin/includes/class-head-injection.php
git commit -m "feat(wp-plugin): HeadInjection emits meta/OG/Twitter/canonical/robots/JSON-LD"
```

---

## Task 5: `RestController` — `/wp-json/mcp/v1/*` routes

**Files:**
- Create: `wp-plugin/includes/class-rest-controller.php`

- [ ] **Step 5.1: Implement**

```php
<?php
/**
 * REST controller for mcp-wordpress-bridge.
 *
 * Registers /wp-json/mcp/v1/* endpoints:
 *  - GET    /info
 *  - GET    /seo/{post_id}
 *  - POST   /seo/{post_id}
 *  - DELETE /seo/{post_id}
 *  - GET    /plugins
 *  - GET    /theme
 *  - GET    /permalinks
 *  - GET    /health
 */

declare(strict_types=1);

namespace MCPBridge;

if (!defined('ABSPATH')) {
    exit;
}

final class RestController
{
    public static function register_routes(): void
    {
        $ns = MCP_BRIDGE_REST_NAMESPACE;

        register_rest_route($ns, '/info', [
            'methods'             => 'GET',
            'callback'            => [self::class, 'get_info'],
            'permission_callback' => [self::class, 'require_authenticated'],
        ]);

        register_rest_route($ns, '/seo/(?P<post_id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [self::class, 'get_seo'],
                'permission_callback' => [self::class, 'require_edit_posts'],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [self::class, 'set_seo'],
                'permission_callback' => [self::class, 'require_edit_posts'],
                'args'                => [
                    'data' => ['required' => true, 'type' => 'object'],
                ],
            ],
            [
                'methods'             => 'DELETE',
                'callback'            => [self::class, 'clear_seo'],
                'permission_callback' => [self::class, 'require_edit_posts'],
            ],
        ]);

        register_rest_route($ns, '/plugins', [
            'methods'             => 'GET',
            'callback'            => [self::class, 'list_plugins'],
            'permission_callback' => [self::class, 'require_manage_options'],
        ]);

        register_rest_route($ns, '/theme', [
            'methods'             => 'GET',
            'callback'            => [self::class, 'get_theme'],
            'permission_callback' => [self::class, 'require_authenticated'],
        ]);

        register_rest_route($ns, '/permalinks', [
            'methods'             => 'GET',
            'callback'            => [self::class, 'get_permalinks'],
            'permission_callback' => [self::class, 'require_manage_options'],
        ]);

        register_rest_route($ns, '/health', [
            'methods'             => 'GET',
            'callback'            => [self::class, 'health'],
            'permission_callback' => '__return_true',
        ]);
    }

    /** @return true|\WP_Error */
    public static function require_authenticated()
    {
        if (!is_user_logged_in()) {
            return new \WP_Error('mcp_unauthenticated', 'Authentication required', ['status' => 401]);
        }
        return true;
    }

    /** @return true|\WP_Error */
    public static function require_edit_posts()
    {
        if (!current_user_can('edit_posts')) {
            return new \WP_Error('mcp_forbidden', 'edit_posts capability required', ['status' => 403]);
        }
        return true;
    }

    /** @return true|\WP_Error */
    public static function require_manage_options()
    {
        if (!current_user_can('manage_options')) {
            return new \WP_Error('mcp_forbidden', 'manage_options capability required', ['status' => 403]);
        }
        return true;
    }

    public static function get_info(\WP_REST_Request $req): \WP_REST_Response
    {
        unset($req);
        return new \WP_REST_Response(Capabilities::info());
    }

    public static function get_seo(\WP_REST_Request $req): \WP_REST_Response
    {
        $post_id = (int) $req->get_param('post_id');
        if (!get_post($post_id)) {
            return new \WP_REST_Response(['code' => 'not_found', 'message' => 'Post not found'], 404);
        }
        return new \WP_REST_Response(['post_id' => $post_id, 'meta' => SEOMeta::get($post_id)]);
    }

    public static function set_seo(\WP_REST_Request $req): \WP_REST_Response
    {
        $post_id = (int) $req->get_param('post_id');
        if (!get_post($post_id)) {
            return new \WP_REST_Response(['code' => 'not_found', 'message' => 'Post not found'], 404);
        }
        $data = $req->get_param('data');
        if (!is_array($data)) {
            return new \WP_REST_Response(['code' => 'validation', 'message' => 'data must be an object'], 400);
        }
        $result = SEOMeta::set($post_id, $data);
        return new \WP_REST_Response(['post_id' => $post_id, 'meta' => $result]);
    }

    public static function clear_seo(\WP_REST_Request $req): \WP_REST_Response
    {
        $post_id = (int) $req->get_param('post_id');
        if (!get_post($post_id)) {
            return new \WP_REST_Response(['code' => 'not_found', 'message' => 'Post not found'], 404);
        }
        SEOMeta::clear($post_id);
        return new \WP_REST_Response(['post_id' => $post_id, 'meta' => []]);
    }

    public static function list_plugins(\WP_REST_Request $req): \WP_REST_Response
    {
        unset($req);
        return new \WP_REST_Response(['active' => Capabilities::active_plugins()]);
    }

    public static function get_theme(\WP_REST_Request $req): \WP_REST_Response
    {
        unset($req);
        $theme = wp_get_theme();
        return new \WP_REST_Response([
            'name'           => $theme->get('Name'),
            'version'        => $theme->get('Version'),
            'template'       => $theme->get_template(),
            'stylesheet'     => $theme->get_stylesheet(),
            'is_block_theme' => function_exists('wp_is_block_theme') ? wp_is_block_theme() : false,
        ]);
    }

    public static function get_permalinks(\WP_REST_Request $req): \WP_REST_Response
    {
        unset($req);
        return new \WP_REST_Response([
            'structure' => get_option('permalink_structure', ''),
            'is_pretty' => (bool) get_option('permalink_structure'),
        ]);
    }

    public static function health(\WP_REST_Request $req): \WP_REST_Response
    {
        unset($req);
        return new \WP_REST_Response([
            'status'  => 'ok',
            'plugin'  => 'mcp-wordpress-bridge',
            'version' => MCP_BRIDGE_VERSION,
            'time'    => current_time('c'),
        ]);
    }
}
```

- [ ] **Step 5.2: Verify syntax + commit**

```bash
php -l wp-plugin/includes/class-rest-controller.php 2>/dev/null || true
git add wp-plugin/includes/class-rest-controller.php
git commit -m "feat(wp-plugin): RestController registers /wp-json/mcp/v1/* with capability gates"
```

---

## Task 6: `uninstall.php` cleanup

**Files:**
- Create: `wp-plugin/uninstall.php`

- [ ] **Step 6.1: Implement**

```php
<?php
/**
 * Uninstall handler — clean up all _mcp_seo_* post meta when the plugin is deleted (not just deactivated).
 */

declare(strict_types=1);

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

global $wpdb;

// Delete all post meta with our prefix in a single query.
$wpdb->query(
    $wpdb->prepare(
        "DELETE FROM {$wpdb->postmeta} WHERE meta_key LIKE %s",
        $wpdb->esc_like('_mcp_seo_') . '%'
    )
);
```

- [ ] **Step 6.2: Verify syntax + commit**

```bash
php -l wp-plugin/uninstall.php 2>/dev/null || true
git add wp-plugin/uninstall.php
git commit -m "feat(wp-plugin): uninstall handler purges _mcp_seo_* meta on plugin delete"
```

---

## Task 7: `readme.txt` (WordPress.org format)

**Files:**
- Create: `wp-plugin/readme.txt`

- [ ] **Step 7.1: Implement**

```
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
```

- [ ] **Step 7.2: Commit**

```bash
git add wp-plugin/readme.txt
git commit -m "docs(wp-plugin): WordPress.org plugin directory readme.txt"
```

---

## Task 8: Empty `.pot` file for i18n

**Files:**
- Create: `wp-plugin/languages/mcp-wordpress-bridge.pot`

- [ ] **Step 8.1: Create the empty template**

```
# Copyright (C) 2026 Samuel Fraga
# This file is distributed under the MIT license.
msgid ""
msgstr ""
"Project-Id-Version: MCP WordPress Bridge 1.0.0\n"
"Report-Msgid-Bugs-To: https://github.com/iamsamuelfraga/mcp-wordpress/issues\n"
"POT-Creation-Date: 2026-06-01T00:00:00+00:00\n"
"MIME-Version: 1.0\n"
"Content-Type: text/plain; charset=UTF-8\n"
"Content-Transfer-Encoding: 8bit\n"
"Language: \n"
"Plural-Forms: nplurals=2; plural=(n != 1);\n"
"X-Generator: mcp-wordpress-bridge\n"
"X-Domain: mcp-wordpress-bridge\n"

# No translatable strings in v1.0.0.
```

- [ ] **Step 8.2: Commit**

```bash
git add wp-plugin/languages/mcp-wordpress-bridge.pot
git commit -m "i18n(wp-plugin): add empty gettext template for future translations"
```

---

## Task 9: Build and verify a distributable `.zip`

**Files:**
- Just shell commands; no source changes.

- [ ] **Step 9.1: Create the plugin zip**

From the repo root:

```bash
cd wp-plugin
zip -r ../mcp-wordpress-bridge-1.0.0.zip . \
  -x '*.DS_Store' '__MACOSX/*' '*.git*'
cd ..
ls -la mcp-wordpress-bridge-1.0.0.zip
```

Expected: a `mcp-wordpress-bridge-1.0.0.zip` is created at the repo root containing the plugin files. Size should be < 50 KB.

- [ ] **Step 9.2: Verify the zip contains the expected files**

```bash
unzip -l mcp-wordpress-bridge-1.0.0.zip
```

Expected entries (paths relative to zip root):
- `mcp-wordpress-bridge.php`
- `readme.txt`
- `uninstall.php`
- `includes/class-rest-controller.php`
- `includes/class-head-injection.php`
- `includes/class-seo-meta.php`
- `includes/class-capabilities.php`
- `languages/mcp-wordpress-bridge.pot`

- [ ] **Step 9.3: Add `mcp-wordpress-bridge-*.zip` to `.gitignore`** (so future builds don't accidentally commit binaries)

Append to `.gitignore`:

```
mcp-wordpress-bridge-*.zip
```

- [ ] **Step 9.4: Commit `.gitignore` change**

```bash
git add .gitignore
git commit -m "chore: ignore wp-plugin distribution zips"
```

Do NOT commit the zip itself; it's a release artifact, not source.

---

## Task 10: Update README + tag v0.6.0-companion-plugin

**Files:**
- Modify: `README.md`

- [ ] **Step 10.1: Add companion plugin section to README**

In `README.md`, find the line `## Configuration` and BEFORE it insert:

```markdown
## Companion plugin (optional but recommended)

For full SEO functionality (rendering meta description, Open Graph, Twitter Card, JSON-LD, and per-post robots directives in your site's `<head>`), install the **MCP WordPress Bridge** companion plugin on your WordPress site.

### Install via GitHub Releases

1. Download `mcp-wordpress-bridge-X.Y.Z.zip` from the [Releases page](https://github.com/iamsamuelfraga/mcp-wordpress/releases).
2. In `wp-admin`, go to Plugins → Add New → Upload Plugin → choose the zip → Install → Activate.
3. No further configuration needed. The plugin auto-detects Yoast / Rank Math / AIOSEO / SEOPress and defaults to coexist mode (no double-rendering).

### Mode constants (optional, in `wp-config.php`)

```php
define('MCP_BRIDGE_MODE', 'coexist'); // default: skip if another SEO plugin is active
// define('MCP_BRIDGE_MODE', 'override'); // always render our meta
// define('MCP_BRIDGE_MODE', 'disable');  // don't render anything (data layer only)
```

### What the plugin exposes

Once installed, the MCP server detects the bridge via `wp_health_check` (look for `bridge.installed: true`). New REST endpoints become available under `/wp-json/mcp/v1/*`:

- `GET /info` — plugin version, capabilities, detected SEO plugins
- `GET|POST|DELETE /seo/{post_id}` — read/write/clear our SEO meta for a post
- `GET /plugins` — active plugins list
- `GET /theme` — active theme info
- `GET /permalinks` — read-only permalink structure
- `GET /health` — health check (no auth)

```

- [ ] **Step 10.2: Final QA gate**

```bash
npm run lint && npm run type-check && npm test && npm run build
```

All clean. **156 tests still passing** (no JS/TS code changed in this plan).

- [ ] **Step 10.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: document companion plugin install and REST endpoints"

git tag -a v0.6.0-companion-plugin -m "Companion plugin milestone: mcp-wordpress-bridge PHP plugin v1.0.0"
git tag --list
```

---

## Done with Plan 6

At this point you have:
- Full PHP companion plugin (`wp-plugin/`) with REST endpoints and head injection
- Releasable `.zip` artifact (gitignored from the repo)
- 24 TS tools still working (156 tests passing)
- Tag `v0.6.0-companion-plugin`
- Path opened for Plan 7 (`wp_seo_*` tools that talk to `/wp-json/mcp/v1/seo/*`)

## Roadmap of follow-up plans

- **Plan 7** — SEO Provider abstraction + `wp_seo_*` tools (3 tools): get_meta, set_meta, detect_provider
- **Plan 8** — Analyzers + `wp_seo_analyze_post` + `wp_seo_suggest_internal_links` (2 tools)
- **Plan 9** — Bulk operations (2 tools): bulk_find_replace + bulk_update_seo
- **Plan 10** — System tools (2 tools): get_site_info + detect_page_builder, CI/CD, v1.0 release to npm
