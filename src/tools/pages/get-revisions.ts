import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ page_id: z.number().int().positive() }).strict();

interface WPRevision {
  id: number;
  parent: number;
  date: string;
  modified: string;
  author: number;
  slug: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
}

export function pagesGetRevisionsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get_revisions',
    description: 'List revisions/autosaves of a page.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const revisions = await client.request<WPRevision[]>(
        `/wp/v2/pages/${input.page_id}/revisions`
      );
      return {
        page_id: input.page_id,
        count: revisions.length,
        revisions: revisions.map((r) => ({
          id: r.id,
          parent: r.parent,
          date: r.date,
          modified: r.modified,
          author_id: r.author,
          title: r.title?.rendered ?? '',
          excerpt: r.excerpt?.rendered ?? '',
          content: r.content?.rendered ?? '',
          slug: r.slug,
        })),
      };
    },
  });
}
