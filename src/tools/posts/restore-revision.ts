import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_id: z.number().int().positive(),
    revision_id: z.number().int().positive(),
  })
  .strict();

interface WPRevisionEdit {
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string; raw?: string };
}

interface WPPostShort {
  id: number;
  status: string;
}

export function postsRestoreRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_restore_revision',
    description:
      'Restore a previous revision of a post. Reads the revision content + title + excerpt, then writes them back to the parent post. The previous state of the parent becomes a new revision automatically.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const rev = await client.request<WPRevisionEdit>(
        `/wp/v2/posts/${input.post_id}/revisions/${input.revision_id}`
      );
      const body: Record<string, unknown> = {
        title: rev.title?.raw ?? rev.title?.rendered ?? '',
        content: rev.content?.raw ?? rev.content?.rendered ?? '',
        excerpt: rev.excerpt?.raw ?? rev.excerpt?.rendered ?? '',
      };
      const updated = await client.request<WPPostShort>(`/wp/v2/posts/${input.post_id}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_restore_revision',
        mode: client.config.mode,
        params: { post_id: input.post_id, revision_id: input.revision_id },
        result: { ok: true, data: { post_id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { post_id: updated.id, restored_from_revision_id: input.revision_id };
    },
  });
}
