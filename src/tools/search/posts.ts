import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    query: z.string().min(1, 'query cannot be empty'),
    type: z.enum(['post', 'term', 'post-format']).optional(),
    subtype: z.string().optional(),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
  })
  .strict();

interface SearchHit {
  id: number;
  title: string;
  url: string;
  type: string;
  subtype: string;
}

export function searchPostsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_search_posts',
    description:
      'Full-text search across posts, pages, custom post types, and terms via the WP /wp/v2/search endpoint. Returns a lightweight result shape (id, title, url, type, subtype). Filter by type=post (default search target) or type=term (taxonomies). For richer content fetch the hit by id via wp_posts_get / wp_pages_get.',
    toolset: 'search',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        search: input.query,
        per_page: input.per_page,
        page: input.page,
      };
      if (input.type) query.type = input.type;
      if (input.subtype) query.subtype = input.subtype;

      const hits = await client.request<SearchHit[]>('/wp/v2/search', { query });
      return {
        count: hits.length,
        page: input.page,
        per_page: input.per_page,
        hits: hits.map((h) => ({
          id: h.id,
          title: h.title,
          url: h.url,
          type: h.type,
          subtype: h.subtype,
        })),
      };
    },
  });
}
