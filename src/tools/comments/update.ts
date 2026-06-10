import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    status: z.enum(['approved', 'hold', 'spam', 'trash']).optional(),
    content: z.string().min(1).optional(),
    author_name: z.string().min(1).optional(),
    author_email: z.string().email().optional(),
    author_url: z.string().url().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'id').length > 0, {
    message: 'at least one field besides id is required',
  });

export function commentsUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_update',
    description:
      'Update a comment. Moderation actions: status=approved (publish), hold (pending), spam, trash. Can also edit content and author fields.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPComment>(`/wp/v2/comments/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/comments'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_comments_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id, status: updated.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeComment(updated);
    },
  });
}
