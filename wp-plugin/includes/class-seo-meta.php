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
