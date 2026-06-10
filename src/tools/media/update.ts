import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().optional(),
    alt_text: z.string().optional(),
    caption: z.string().optional(),
    description: z.string().optional(),
    post: z.number().int().nonnegative().optional(),
    slug: z.string().optional(),
    status: z.enum(['inherit', 'private']).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'id').length > 0, {
    message: 'at least one field besides id is required',
  });

export function mediaUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_update',
    description:
      "Generic partial update of media item fields: title, alt_text, caption, description, attached post, slug, status. Use wp_media_set_alt_text for the focused alt+caption+description tool when that's all you need.",
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPMedia>(`/wp/v2/media/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/media'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_media_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeMedia(updated);
    },
  });
}
