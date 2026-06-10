import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function commentsGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_get',
    description: 'Fetch a single comment by id, including author email (edit context).',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const comment = await client.request<WPComment>(`/wp/v2/comments/${input.id}`, {
        query: { context: input.context },
      });
      return normalizeComment(comment);
    },
  });
}
