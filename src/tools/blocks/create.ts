import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z
  .object({
    title: z.string().min(1).max(300),
    content: z.string().min(1),
    status: z.enum(['publish', 'draft', 'pending', 'private']).default('publish'),
    slug: z.string().optional(),
  })
  .strict();

export function blocksCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_create',
    description:
      'Create a new reusable block. Content should be Gutenberg block markup (e.g., <!-- wp:paragraph -->text<!-- /wp:paragraph -->). Status defaults to publish (reusable blocks are typically immediately available for embedding).',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPBlock>('/wp/v2/blocks', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/blocks'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_blocks_create',
        mode: client.config.mode,
        params: { title: input.title },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeBlock(created, { includeContent: true });
    },
  });
}
