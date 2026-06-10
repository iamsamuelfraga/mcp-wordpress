import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function mediaGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_get',
    description:
      'Fetch a single media item by id with all metadata: dimensions, file size, thumbnails, alt text, caption, attached post.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const media = await client.request<WPMedia>(`/wp/v2/media/${input.id}`, {
        query: { context: input.context },
      });
      return normalizeMedia(media);
    },
  });
}
