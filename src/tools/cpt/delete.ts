import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z
  .object({
    post_type: z
      .string()
      .min(1)
      .regex(/^[a-z0-9_-]+$/),
    id: z.number().int().positive(),
    force: z.boolean().default(false),
    confirm: z.string().optional(),
  })
  .strict();

export function cptDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_delete',
    description:
      'Delete an item of any CPT. Default to trash. force=true with confirm="DELETE_PERMANENTLY_<id>" for hard delete (requires MODE=full).',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      if (input.force) {
        const expected = `DELETE_PERMANENTLY_${input.id}`;
        if (input.confirm !== expected) {
          throw new WPError(
            'confirm_required',
            `Hard delete requires confirm="${expected}". Got: ${input.confirm ?? '(missing)'}`,
            { expected_confirm: expected }
          );
        }
        client.modeGuard.require('hard-delete');
      } else {
        client.modeGuard.require('delete-trash');
      }
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/${input.post_type}/${input.id}`, {
        method: 'DELETE',
        query: { force: input.force },
        cacheInvalidatePrefixes: [`/wp/v2/${input.post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_cpt_delete',
        mode: client.config.mode,
        params: { post_type: input.post_type, id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { post_type: input.post_type, id: input.id, force: input.force, deleted: true };
    },
  });
}
