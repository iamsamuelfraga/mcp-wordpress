import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ post_id: z.number().int().positive() }).strict();

export function seoGetMetaTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_get_meta',
    description:
      'Read the current SEO meta for a post (title, description, OG, Twitter, canonical, robots, JSON-LD, focus_keyword). The meta is read from whichever SEO provider is active — call wp_seo_detect_provider first to know which one.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const provider = await client.getSeoProvider();
      const meta = await provider.getMeta(input.post_id);
      return {
        post_id: input.post_id,
        provider: provider.name,
        meta,
      };
    },
  });
}
