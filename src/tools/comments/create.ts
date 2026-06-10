import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z
  .object({
    post: z.number().int().positive(),
    content: z.string().min(1, 'content cannot be empty'),
    parent: z.number().int().nonnegative().optional(),
    author: z.number().int().positive().optional(),
    author_name: z.string().min(1).optional(),
    author_email: z.string().email().optional(),
    author_url: z.string().url().optional(),
    author_ip: z.string().optional(),
    author_user_agent: z.string().optional(),
    status: z.enum(['approved', 'hold', 'spam']).optional(),
    date: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export function commentsCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_create',
    description:
      'Create a comment (or reply via parent). When author is omitted, author_name + author_email are required.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPComment>('/wp/v2/comments', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/comments'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_comments_create',
        mode: client.config.mode,
        params: { post: input.post, parent: input.parent },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeComment(created);
    },
  });
}
