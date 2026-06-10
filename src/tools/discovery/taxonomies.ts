import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    type: z.string().optional(),
  })
  .strict();

interface WPTaxonomy {
  name: string;
  slug: string;
  rest_base?: string;
  rest_namespace?: string;
  types?: string[];
  hierarchical?: boolean;
  description?: string;
}

export function discoveryTaxonomiesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_taxonomies',
    description:
      'List all taxonomies registered on this site, including custom (e.g., product_cat for WooCommerce). Optional type filter to list only taxonomies associated with a given post type.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {};
      if (input.type) query.type = input.type;
      const obj = await client.request<Record<string, WPTaxonomy>>('/wp/v2/taxonomies', { query });
      const taxonomies = Object.values(obj).map((t) => ({
        slug: t.slug,
        name: t.name,
        rest_base: t.rest_base ?? t.slug,
        rest_namespace: t.rest_namespace ?? 'wp/v2',
        types: t.types ?? [],
        hierarchical: t.hierarchical ?? false,
        description: t.description ?? '',
      }));
      return { count: taxonomies.length, taxonomies };
    },
  });
}
