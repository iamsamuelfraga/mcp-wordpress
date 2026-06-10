import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPStatus {
  name: string;
  slug: string;
  public?: boolean;
  queryable?: boolean;
  protected?: boolean;
  private?: boolean;
  show_in_list?: boolean;
}

export function discoveryStatusesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_post_statuses',
    description:
      'List all available post statuses (built-in: publish/draft/pending/private/future and any custom statuses).',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const obj = await client.request<Record<string, WPStatus>>('/wp/v2/statuses');
      const statuses = Object.values(obj).map((s) => ({
        slug: s.slug,
        name: s.name,
        public: s.public ?? false,
        queryable: s.queryable ?? false,
        protected: s.protected ?? false,
        private: s.private ?? false,
      }));
      return { count: statuses.length, statuses };
    },
  });
}
