import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    name: z.string().min(1, 'name cannot be empty').max(200),
    slug: z.string().optional(),
    description: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
  })
  .strict();

export function createCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_create_category',
    description:
      'Create a new blog category. Supports hierarchy via parent (category id). The name is required; slug auto-generated from name if omitted.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPTerm>('/wp/v2/categories', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/categories'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_create_category',
        mode: client.config.mode,
        params: { name: input.name, parent: input.parent },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeTerm(created);
    },
  });
}
