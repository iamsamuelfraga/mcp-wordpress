import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_type: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[a-z0-9_-]+$/, 'post_type must match the REST base from wp_get_post_types'),
    status: z.string().default('publish'),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    search: z.string().optional(),
    orderby: z.enum(['date', 'modified', 'title', 'id']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

interface CPTItem {
  id: number;
  type: string;
  title: { rendered: string };
  slug: string;
  status: string;
  date: string;
  modified: string;
  link: string;
  meta?: Record<string, unknown>;
  content?: { rendered: string };
  excerpt?: { rendered: string };
}

export function cptListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_list',
    description:
      'List items of any registered Custom Post Type. The post_type parameter must match the rest_base value returned by wp_get_post_types (e.g., "product" for WooCommerce, "event" for The Events Calendar). For built-in posts/pages, prefer wp_posts_list / wp_pages_list.',
    toolset: 'cpt',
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
      const items = await client.request<CPTItem[]>(`/wp/v2/${input.post_type}`, { query });
      return {
        post_type: input.post_type,
        count: items.length,
        page: input.page,
        per_page: input.per_page,
        items: items.map((i) => ({
          id: i.id,
          type: i.type,
          title: i.title?.rendered ?? '',
          slug: i.slug,
          status: i.status,
          date: i.date,
          modified: i.modified,
          link: i.link,
          meta: i.meta ?? {},
        })),
      };
    },
  });
}
