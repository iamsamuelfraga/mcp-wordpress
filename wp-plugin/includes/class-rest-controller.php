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
