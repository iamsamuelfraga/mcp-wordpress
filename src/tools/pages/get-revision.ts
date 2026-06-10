import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    page_id: z.number().int().positive(),
    revision_id: z.number().int().positive(),
  })
  .strict();

interface WPRevision {
  id: number;
  parent: number;
  date: string;
  modified: string;
  author: number;
  slug: string;
  title: { rendered: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string };
}

export function pagesGetRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get_revision',
    description: 'Fetch a single revision of a page by id.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const r = await client.request<WPRevision>(
        `/wp/v2/pages/${input.page_id}/revisions/${input.revision_id}`
      );
      return {
        id: r.id,
        parent_page_id: r.parent,
        date: r.date,
        modified: r.modified,
        author_id: r.author,
        title: r.title?.rendered ?? '',
        content: r.content?.rendered ?? '',
        excerpt: r.excerpt?.rendered ?? '',
      };
    },
  });
}
