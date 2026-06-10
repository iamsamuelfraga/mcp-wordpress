import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    page_id: z.number().int().positive(),
    revision_id: z.number().int().positive(),
  })
  .strict();

interface WPRevisionEdit {
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string; raw?: string };
}

interface WPPageShort {
  id: number;
  status: string;
}

export function pagesRestoreRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_restore_revision',
    description:
      'Restore a previous revision of a page (writes revision title/content/excerpt back to the parent page).',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const rev = await client.request<WPRevisionEdit>(
        `/wp/v2/pages/${input.page_id}/revisions/${input.revision_id}`
      );
      const body: Record<string, unknown> = {
        title: rev.title?.raw ?? rev.title?.rendered ?? '',
        content: rev.content?.raw ?? rev.content?.rendered ?? '',
        excerpt: rev.excerpt?.raw ?? rev.excerpt?.rendered ?? '',
      };
      const updated = await client.request<WPPageShort>(`/wp/v2/pages/${input.page_id}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_restore_revision',
        mode: client.config.mode,
        params: { page_id: input.page_id, revision_id: input.revision_id },
        result: { ok: true, data: { page_id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { page_id: updated.id, restored_from_revision_id: input.revision_id };
    },
  });
}
