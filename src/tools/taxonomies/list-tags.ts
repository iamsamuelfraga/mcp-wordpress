import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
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

export function listTagsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_list_tags',
    description:
      'List blog tags. Tags are flat (no hierarchy). Returns terms with post counts. Filter by search text or hide tags with zero posts.',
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
      if (input.hide_empty !== undefined) query.hide_empty = input.hide_empty;

      const terms = await client.request<WPTerm[]>('/wp/v2/tags', { query });
      return {
        count: terms.length,
        page: input.page,
        per_page: input.per_page,
        tags: terms.map(normalizeTerm),
      };
    },
  });
}
