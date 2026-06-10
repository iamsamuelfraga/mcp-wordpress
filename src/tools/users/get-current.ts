import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({}).strict();

export function usersGetCurrentTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_get_current',
    description:
      'Return the user associated with the Application Password used to authenticate. Useful for "whoami" checks and discovering current role/capabilities.',
    toolset: 'users',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const user = await client.request<WPUser>('/wp/v2/users/me', { query: { context: 'edit' } });
      return normalizeUser(user);
    },
  });
}
