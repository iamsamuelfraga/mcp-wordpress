import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    status: z.enum(['publish', 'future', 'draft', 'pending', 'private', 'any']).default('publish'),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    search: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
    author: z.number().int().positive().optional(),
    orderby: z
      .enum(['menu_order', 'date', 'modified', 'title', 'id', 'relevance'])
      .default('menu_order'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export function pagesListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_list',
    description:
      'List pages with filters. Pages support a hierarchy via parent (use parent=N to list direct children of page N, parent=0 for top-level). Default orders by menu_order ascending — the typical navigation order.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        status: input.status,
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.author) query.author = input.author;

      const pages = await client.request<WPPage[]>('/wp/v2/pages', { query });
      return {
        count: pages.length,
        page: input.page,
        per_page: input.per_page,
        pages: pages.map((p) => normalizePage(p)),
      };
    },
  });
}
