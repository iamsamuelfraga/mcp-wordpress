import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    reassign: z.number().int().positive(),
    confirm: z.string(),
  })
  .strict();

export function usersDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_delete',
    description:
      'Delete a user (WP REST has no trash for users — always permanent). Required: id, reassign (user id to inherit deleted user\'s content), confirm="DELETE_USER_<id>". Requires MODE=full.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_USER_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError(
          'confirm_required',
          `User delete requires confirm="${expected}". Got: ${input.confirm}`,
          { expected_confirm: expected }
        );
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/users/${input.id}`, {
        method: 'DELETE',
        query: { force: true, reassign: input.reassign },
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_users_delete',
        mode: client.config.mode,
        params: { id: input.id, reassign: input.reassign },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: input.id, reassigned_to: input.reassign, deleted: true };
    },
  });
}
