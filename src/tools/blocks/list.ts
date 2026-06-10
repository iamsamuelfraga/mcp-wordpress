import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
    status: z.enum(['publish', 'draft', 'pending', 'private', 'any']).default('publish'),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['date', 'modified', 'title', 'id']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export function blocksListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_list',
    description:
      'List reusable Gutenberg blocks (post type wp_block). These are user-created reusable block compositions, used to insert the same content across multiple posts/pages.',
    toolset: 'blocks',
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
      const blocks = await client.request<WPBlock[]>('/wp/v2/blocks', { query });
      return { count: blocks.length, blocks: blocks.map((b) => normalizeBlock(b)) };
    },
  });
}
