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

export function deleteCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_delete_category',
    description:
      'Delete a category (WP REST has no trash for terms — always permanent). Required: confirm="DELETE_CATEGORY_<id>". Requires MODE=full. Posts in this category are NOT deleted; they lose the category assignment.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_CATEGORY_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError(
          'confirm_required',
          `Delete category requires confirm="${expected}". Got: ${input.confirm}`,
          { expected_confirm: expected }
        );
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/categories/${input.id}`, {
        method: 'DELETE',
        query: { force: true },
        cacheInvalidatePrefixes: ['/wp/v2/categories'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_delete_category',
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
