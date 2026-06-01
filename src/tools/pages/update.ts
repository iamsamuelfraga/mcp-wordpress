import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1).max(300).optional(),
    content: z.string().min(1).optional(),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).optional(),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    parent: z.number().int().nonnegative().optional(),
    menu_order: z.number().int().optional(),
    template: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict()
  .refine(
    (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
    { message: 'at least one updatable field is required besides id' }
  );

export function pagesUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_update',
    description:
      'Partially update an existing page by id. Only provided fields are changed. Status transitions to publish/future/private require the publish tier. Use parent to re-parent the page in the hierarchy.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPPage>(`/wp/v2/pages/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePage(updated, { includeContent: true });
    },
  });
}
