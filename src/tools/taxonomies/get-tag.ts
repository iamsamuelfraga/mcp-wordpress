import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function getTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_get_tag',
    description: 'Fetch a single tag by id.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const term = await client.request<WPTerm>(`/wp/v2/tags/${input.id}`);
      return normalizeTerm(term);
    },
  });
}
