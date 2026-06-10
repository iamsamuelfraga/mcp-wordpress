import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function getCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_get_category',
    description: 'Fetch a single category by id.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const term = await client.request<WPTerm>(`/wp/v2/categories/${input.id}`);
      return normalizeTerm(term);
    },
  });
}
