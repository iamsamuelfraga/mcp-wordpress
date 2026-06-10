import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    confirm: z.string(),
  })
  .strict();

export function deleteTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_delete_tag',
    description:
      'Delete a tag (always permanent — no trash). Required: confirm="DELETE_TAG_<id>". Requires MODE=full.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_TAG_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError(
          'confirm_required',
          `Delete tag requires confirm="${expected}". Got: ${input.confirm}`,
          { expected_confirm: expected }
        );
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/tags/${input.id}`, {
        method: 'DELETE',
        query: { force: true },
        cacheInvalidatePrefixes: ['/wp/v2/tags'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_delete_tag',
        mode: client.config.mode,
        params: { id: input.id },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: input.id, deleted: true };
    },
  });
}
