import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ post_id: z.number().int().positive() }).strict();

interface WPRevision {
  id: number;
  parent: number;
  date: string;
  modified: string;
  author: number;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
  slug: string;
}

export function postsRevisionsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_get_revisions',
    description:
      'List revisions of a post (autosaves + manual revisions). Returns each revision with id, parent post id, author, dates, and rendered title/content/excerpt. Read-only.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const revisions = await client.request<WPRevision[]>(
        `/wp/v2/posts/${input.post_id}/revisions`
      );
      return {
        post_id: input.post_id,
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
