import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    title: z.string().min(1, 'title cannot be empty').max(300),
    content: z.string().min(1, 'content cannot be empty'),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).default('draft'),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    parent: z.number().int().nonnegative().optional(),
    menu_order: z.number().int().optional(),
    template: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();

export function pagesCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_create',
    description:
      'Create a new page. Default status="draft" (safe). Supports hierarchy via parent (page id) and ordering via menu_order. Publish/future/private require publish tier.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const startedAt = Date.now();
      const created = await client.request<WPPage>('/wp/v2/pages', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_create',
        mode: client.config.mode,
        params: { title: input.title, status: input.status, parent: input.parent },
        result: { ok: true, data: { id: created.id, status: created.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePage(created, { includeContent: true });
    },
  });
}
