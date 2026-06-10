import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    title: z.string().optional(),
    description: z.string().optional(),
    url: z.string().url().optional(),
    email: z.string().email().optional(),
    timezone: z.string().optional(),
    date_format: z.string().optional(),
    time_format: z.string().optional(),
    start_of_week: z.number().int().min(0).max(6).optional(),
    language: z.string().optional(),
    posts_per_page: z.number().int().min(1).max(100).optional(),
    default_category: z.number().int().positive().optional(),
    default_comment_status: z.enum(['open', 'closed']).optional(),
    default_ping_status: z.enum(['open', 'closed']).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one setting field is required' });

export function updateSiteSettingsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_update_site_settings',
    description:
      'Update site-wide settings (title, tagline, URL, language, timezone, default category, posts_per_page, etc.). Requires manage_options capability. Treats this as a publish-tier change because it affects every visitor to the site.',
    toolset: 'system',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<Record<string, unknown>>('/wp/v2/settings', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/settings'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_update_site_settings',
        mode: client.config.mode,
        params: { fields: Object.keys(input) },
        result: { ok: true, data: { fields_returned: Object.keys(updated).length } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { updated_fields: Object.keys(input), settings: updated };
    },
  });
}
