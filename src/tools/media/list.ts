import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z
  .object({
    media_type: z.enum(['image', 'video', 'audio', 'application', 'text', 'file']).optional(),
    mime_type: z.string().optional(),
    search: z.string().optional(),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    after: z.string().datetime({ offset: true }).optional(),
    before: z.string().datetime({ offset: true }).optional(),
    parent: z.number().int().nonnegative().optional(),
    orderby: z.enum(['date', 'modified', 'title', 'id']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export function mediaListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_list',
    description:
      'List media library items with filters. Filter by media_type (image/video/audio/file), exact mime_type (e.g. "image/png"), search text, date range, or parent post. Returns normalized media including source_url and thumbnails.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.media_type) query.media_type = input.media_type;
      if (input.mime_type) query.mime_type = input.mime_type;
      if (input.search) query.search = input.search;
      if (input.after) query.after = input.after;
      if (input.before) query.before = input.before;
      if (input.parent !== undefined) query.parent = input.parent;

      const items = await client.request<WPMedia[]>('/wp/v2/media', { query });
      return {
        count: items.length,
        page: input.page,
        per_page: input.per_page,
        media: items.map(normalizeMedia),
      };
    },
  });
}
