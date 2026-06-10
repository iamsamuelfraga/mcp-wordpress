import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z
  .object({
    username: z.string().min(1).max(60),
    email: z.string().email(),
    password: z.string().min(8),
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
  .strict();

export function usersCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_create',
    description:
      'Create a new WordPress user. Required: username, email, password. Optional: name, first_name, last_name, url, description, roles. Roles default to subscriber.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPUser>('/wp/v2/users', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_users_create',
        mode: client.config.mode,
        params: { username: input.username, email: input.email, roles: input.roles },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeUser(created);
    },
  });
}
