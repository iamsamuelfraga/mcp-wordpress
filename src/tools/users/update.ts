import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    email: z.string().email().optional(),
    password: z.string().min(8).optional(),
    name: z.string().optional(),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    url: z.string().url().optional(),
    description: z.string().optional(),
    locale: z.string().optional(),
    nickname: z.string().optional(),
    slug: z.string().optional(),
    roles: z.array(z.string()).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'id').length > 0, {
    message: 'at least one field besides id is required',
  });

export function usersUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_update',
    description:
      'Partially update a user by id. Can change profile fields, password, or roles. Self-update permitted; updating other users requires elevated capabilities.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPUser>(`/wp/v2/users/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_users_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeUser(updated);
    },
  });
}
