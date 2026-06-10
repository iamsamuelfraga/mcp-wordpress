import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

export function discoverySiteCapabilitiesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_site_capabilities',
    description:
      'High-level summary of what this WP install supports: list of post types (slugs only), taxonomies (slugs only), REST API namespaces, whether the mcp-wordpress-bridge plugin is installed. Useful as a single "what can I do here?" probe.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const [types, taxonomies, root] = await Promise.all([
        client.request<Record<string, { rest_base?: string }>>('/wp/v2/types'),
        client.request<Record<string, { rest_base?: string }>>('/wp/v2/taxonomies'),
        client.request<{ namespaces?: string[] }>('/'),
      ]);
      const namespaces = root.namespaces ?? [];
      return {
        post_types: Object.keys(types),
        taxonomies: Object.keys(taxonomies),
        rest_namespaces: namespaces,
        bridge_installed: namespaces.includes('mcp/v1'),
        yoast_installed: namespaces.includes('yoast/v1'),
        rankmath_installed: namespaces.includes('rankmath/v1'),
      };
    },
  });
}
