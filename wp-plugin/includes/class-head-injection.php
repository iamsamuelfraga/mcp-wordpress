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
