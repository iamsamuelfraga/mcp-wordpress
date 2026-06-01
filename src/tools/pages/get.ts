import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function pagesGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get',
    description:
      'Fetch a single page by ID with full content. Use context=edit (default) for raw fields, context=view for the public rendered version only.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const page = await client.request<WPPage>(`/wp/v2/pages/${input.id}`, {
        query: { context: input.context },
      });
      return normalizePage(page, { includeContent: true });
    },
  });
}
