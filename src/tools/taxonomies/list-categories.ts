import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
    hide_empty: z.boolean().optional(),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(20)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['name', 'slug', 'count', 'id', 'include']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export function listCategoriesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_list_categories',
    description:
      'List blog categories with filters: search, parent (for hierarchical children), hide_empty (categories with no posts), ordering. Returns terms with post counts.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.hide_empty !== undefined) query.hide_empty = input.hide_empty;

      const terms = await client.request<WPTerm[]>('/wp/v2/categories', { query });
      return {
        count: terms.length,
        page: input.page,
        per_page: input.per_page,
        categories: terms.map(normalizeTerm),
      };
    },
  });
}
