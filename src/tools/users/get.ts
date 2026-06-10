import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function usersGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_get',
    description:
      'Fetch a single user by id. Edit context returns email, locale, capabilities (requires manage_options).',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const user = await client.request<WPUser>(`/wp/v2/users/${input.id}`, {
        query: { context: input.context },
      });
      return normalizeUser(user);
    },
  });
}
