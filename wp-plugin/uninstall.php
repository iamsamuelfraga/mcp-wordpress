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
