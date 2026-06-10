import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPType {
  name: string;
  slug: string;
  rest_base?: string;
  rest_namespace?: string;
  hierarchical?: boolean;
  taxonomies?: string[];
  supports?: Record<string, boolean>;
  description?: string;
  icon?: string | null;
}

export function discoveryPostTypesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_post_types',
    description:
      'List all post types registered on this site, including built-in (post, page) and custom (WooCommerce products, ACF CPTs, etc.). Returns rest_base, hierarchy, supported features, taxonomies. Use this before wp_cpt_* tools.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const obj = await client.request<Record<string, WPType>>('/wp/v2/types');
      const types = Object.values(obj).map((t) => ({
        slug: t.slug,
        name: t.name,
        rest_base: t.rest_base ?? t.slug,
        rest_namespace: t.rest_namespace ?? 'wp/v2',
        hierarchical: t.hierarchical ?? false,
        taxonomies: t.taxonomies ?? [],
        supports: t.supports ?? {},
        description: t.description ?? '',
      }));
      return { count: types.length, types };
    },
  });
}
