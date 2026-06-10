import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z
  .object({
    post: z.number().int().positive().optional(),
    parent: z.number().int().nonnegative().optional(),
    author: z.number().int().positive().optional(),
    status: z.enum(['approved', 'hold', 'spam', 'trash', 'any']).default('approved'),
    type: z.enum(['comment', 'trackback', 'pingback', 'any']).default('comment'),
    search: z.string().optional(),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['date', 'date_gmt', 'id', 'include']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export function commentsListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_list',
    description:
      'List comments with filters: post, parent, author, status (approved/hold/spam/trash/any), type, search, ordering. Hold status = pending moderation.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
        status: input.status,
        type: input.type,
      };
      if (input.post) query.post = input.post;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.author) query.author = input.author;
      if (input.search) query.search = input.search;
      const comments = await client.request<WPComment[]>('/wp/v2/comments', { query });
      return {
        count: comments.length,
        page: input.page,
        per_page: input.per_page,
        comments: comments.map(normalizeComment),
      };
    },
  });
}
