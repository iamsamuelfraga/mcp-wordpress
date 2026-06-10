import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
    roles: z.array(z.string()).optional(),
    who: z.enum(['authors']).optional(),
    per_page: z
      .number()
      .int()
      .min(1)
      .default(10)
      .transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['id', 'name', 'slug', 'registered_date']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
    context: z.enum(['view', 'edit']).default('view'),
  })
  .strict();

export function usersListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_list',
    description:
      'List users. Filter by search text, roles (comma-separated array), who=authors (only users who have published posts). Context=edit returns email + locale + capabilities (requires manage_options).',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
        context: input.context,
      };
      if (input.search) query.search = input.search;
      if (input.roles) query.roles = input.roles.join(',');
      if (input.who) query.who = input.who;
      const users = await client.request<WPUser[]>('/wp/v2/users', { query });
      return {
        count: users.length,
        page: input.page,
        per_page: input.per_page,
        users: users.map(normalizeUser),
      };
    },
  });
}
