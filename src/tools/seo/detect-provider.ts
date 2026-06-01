import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

export function seoDetectProviderTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_detect_provider',
    description:
      'Detect which SEO provider is active for this WordPress site (bridge / yoast / rankmath / null) and report its capabilities. Use this before calling wp_seo_set_meta to know what fields will actually be persisted and rendered.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const provider = await client.getSeoProvider();
      return {
        provider: provider.name,
        capabilities: provider.capabilities(),
      };
    },
  });
}
