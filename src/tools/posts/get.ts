import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function postsGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_get',
    description:
      'Fetch a single blog post by ID. Returns the normalized post with full content (rendered HTML). Use context=edit (default) to include raw fields when available; context=view for the public-facing rendered version only.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const post = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        query: { context: input.context },
      });
      return normalizePost(post, { includeContent: true });
    },
  });
}
