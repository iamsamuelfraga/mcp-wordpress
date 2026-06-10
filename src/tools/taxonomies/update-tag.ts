import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    name: z.string().min(1).max(200).optional(),
    slug: z.string().optional(),
    description: z.string().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'id').length > 0, {
    message: 'at least one field besides id is required',
  });

export function updateTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_update_tag',
    description: 'Update a tag. Can change name, slug, or description.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPTerm>(`/wp/v2/tags/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/tags'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_update_tag',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeTerm(updated);
    },
  });
}
