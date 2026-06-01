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
