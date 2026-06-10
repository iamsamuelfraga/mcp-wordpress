import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1).max(300).optional(),
    content: z.string().min(1).optional(),
    status: z.enum(['publish', 'draft', 'pending', 'private']).optional(),
    slug: z.string().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'id').length > 0, {
    message: 'at least one field besides id is required',
  });

export function blocksUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_update',
    description:
      'Partially update a reusable block. NOTE: editing a reusable block updates its content in every post/page that uses it.',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPBlock>(`/wp/v2/blocks/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/blocks'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_blocks_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeBlock(updated, { includeContent: true });
    },
  });
}
