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
