import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    alt_text: z.string(),
    caption: z.string().optional(),
    description: z.string().optional(),
  })
  .strict();

export function mediaSetAltTextTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_set_alt_text',
    description:
      'Update accessibility and descriptive metadata of a media item: alt_text (required), caption and description (optional). Useful for bulk SEO improvements on existing media. Empty alt_text is allowed (explicitly clearing).',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const body: Record<string, unknown> = { alt_text: input.alt_text };
      if (input.caption !== undefined) body.caption = input.caption;
      if (input.description !== undefined) body.description = input.description;

      const startedAt = Date.now();
      const updated = await client.request<WPMedia>(`/wp/v2/media/${input.id}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: ['/wp/v2/media'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_media_set_alt_text',
        mode: client.config.mode,
        params: { id: input.id, fields: Object.keys(body) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeMedia(updated);
    },
  });
}
