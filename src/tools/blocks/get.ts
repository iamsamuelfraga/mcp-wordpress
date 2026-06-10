import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function blocksGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_get',
    description: 'Fetch a single reusable block by id with full content (Gutenberg block markup).',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const block = await client.request<WPBlock>(`/wp/v2/blocks/${input.id}`, {
        query: { context: input.context },
      });
      return normalizeBlock(block, { includeContent: true });
    },
  });
}
