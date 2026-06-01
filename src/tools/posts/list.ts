import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    status: z.enum(['publish', 'future', 'draft', 'pending', 'private', 'any']).default('publish'),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    search: z.string().optional(),
    author: z.number().int().positive().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    orderby: z.enum(['date', 'modified', 'title', 'id', 'relevance']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
    after: z.string().datetime().optional(),
    before: z.string().datetime().optional(),
  })
  .strict();

interface WPPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  author: number;
  categories: number[];
  tags: number[];
  featured_media: number;
}

interface NormalizedPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  link: string;
  title: string;
  excerpt: string;
  author_id: number;
  category_ids: number[];
  tag_ids: number[];
  featured_media_id: number | null;
}

function normalize(post: WPPost): NormalizedPost {
  return {
    id: post.id,
    date: post.date,
    modified: post.modified,
    slug: post.slug,
    status: post.status,
    link: post.link,
    title: post.title?.rendered ?? '',
    excerpt: post.excerpt?.rendered ?? '',
    author_id: post.author,
    category_ids: post.categories ?? [],
    tag_ids: post.tags ?? [],
    featured_media_id: post.featured_media || null,
  };
}

export function postsListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_list',
    description:
      'List blog posts with filters: status, search, author, categories, tags, date range, ordering. Returns normalized post summaries (id, title, excerpt, slug, status, dates, author, taxonomies). Use wp_posts_get to fetch full content.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        status: input.status,
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.author) query.author = input.author;
      if (input.categories) query.categories = input.categories.join(',');
      if (input.tags) query.tags = input.tags.join(',');
      if (input.after) query.after = input.after;
      if (input.before) query.before = input.before;

      const posts = await client.request<WPPost[]>('/wp/v2/posts', { query });
      return {
        count: posts.length,
        page: input.page,
        per_page: input.per_page,
        posts: posts.map(normalize),
      };
    },
  });
}
