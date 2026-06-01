import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    force: z.boolean().default(false),
    confirm: z.string().optional(),
  })
  .strict();

export function mediaDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_delete',
    description:
      'Delete a media item. Default sends to trash (recoverable). Pass force=true with confirm="DELETE_PERMANENTLY_<id>" to permanently delete (requires MODE=full). Note: WP\'s native UI offers no trash recovery for media by default — many sites have ATTACHMENT_DEFAULT_TRASH disabled. Verify your site\'s behavior before relying on the trash.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      if (input.force) {
        const expected = `DELETE_PERMANENTLY_${input.id}`;
        if (input.confirm !== expected) {
          throw new WPError(
            'confirm_required',
            `Hard delete requires confirm="${expected}" exactly. Got: ${input.confirm ?? '(missing)'}`,
            { expected_confirm: expected }
          );
        }
        client.modeGuard.require('hard-delete');
      } else {
        client.modeGuard.require('delete-trash');
      }
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/media/${input.id}`, {
        method: 'DELETE',
        query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/media'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_media_delete',
        mode: client.config.mode,
        params: { id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: input.id, force: input.force, deleted: true };
    },
  });
}
