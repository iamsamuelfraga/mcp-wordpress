import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function postsPublishTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_publish',
    description:
      'Publish an existing post by id (sets status to "publish"). Shortcut for wp_posts_update with status="publish". Requires publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        method: 'POST',
        body: { status: 'publish' },
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_publish',
        mode: client.config.mode,
        params: { id: input.id },
        result: { ok: true, data: { id: updated.id, status: updated.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: false });
    },
  });
}
