import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPRoot {
  name?: string;
  description?: string;
  url?: string;
  home?: string;
  gmt_offset?: number;
  timezone_string?: string;
  namespaces?: string[];
  authentication?: Record<string, unknown>;
}

export function healthCheckTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_health_check',
    description:
      'Verify connectivity, authentication, and capabilities of the configured WordPress site. Returns reachability, REST API namespaces, and whether the MCP Bridge companion plugin is installed.',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      const root = await client.request<WPRoot>('/');
      const namespaces = root.namespaces ?? [];
      return {
        url: root.url ?? client.config.wp.url,
        title: root.name ?? null,
        description: root.description ?? null,
        timezone: root.timezone_string ?? null,
        rest_api: {
          reachable: true,
          namespaces,
        },
        bridge: {
          installed: namespaces.includes('mcp/v1'),
        },
        seo_plugins: {
          yoast: namespaces.includes('yoast/v1'),
          rankmath: namespaces.includes('rankmath/v1'),
        },
      };
    },
  });
}
