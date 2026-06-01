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

export function pagesDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_delete',
    description:
      'Delete a page. Default sends it to the trash (recoverable). Pass force=true with confirm="DELETE_PERMANENTLY_<id>" to permanently delete (requires MODE=full). Deleting a parent page with children: WP behavior is to orphan children (their parent becomes 0); the MCP does not auto-cascade.',
    toolset: 'pages',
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
      const result = await client.request<unknown>(`/wp/v2/pages/${input.id}`, {
        method: 'DELETE',
        query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_delete',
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
