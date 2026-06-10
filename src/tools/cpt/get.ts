import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_type: z
      .string()
      .min(1)
      .regex(/^[a-z0-9_-]+$/),
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

interface CPTItem {
  id: number;
  type: string;
  title: { rendered: string };
  content?: { rendered: string; raw?: string; protected: boolean };
  slug: string;
  status: string;
  date: string;
  modified: string;
  link: string;
  meta?: Record<string, unknown>;
}

export function cptGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_get',
    description:
      'Fetch a single item of a Custom Post Type by id. post_type must match rest_base from wp_get_post_types.',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const item = await client.request<CPTItem>(`/wp/v2/${input.post_type}/${input.id}`, {
        query: { context: input.context },
      });
      return {
        id: item.id,
        type: item.type,
        title: item.title?.rendered ?? '',
        content: item.content?.rendered ?? '',
        slug: item.slug,
        status: item.status,
        date: item.date,
        modified: item.modified,
        link: item.link,
        meta: item.meta ?? {},
      };
    },
  });
}
