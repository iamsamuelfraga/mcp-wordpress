import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({}).strict();

interface WPRoot {
  name?: string;
  description?: string;
  url?: string;
  home?: string;
  timezone_string?: string;
  gmt_offset?: number;
  namespaces?: string[];
  site_logo?: number;
  site_icon?: number;
}

interface WPSettings {
  title?: string;
  description?: string;
  url?: string;
  email?: string;
  timezone?: string;
  date_format?: string;
  time_format?: string;
  start_of_week?: number;
  language?: string;
  posts_per_page?: number;
  default_category?: number;
  default_comment_status?: string;
  default_ping_status?: string;
}

export function getSiteInfoTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_site_info',
    description:
      'Read site-level configuration: title, tagline, URL, language, timezone, date/time formats, posts-per-page, sitemap URL, and admin email (if accessible). Combines /wp-json/ root with /wp-json/wp/v2/settings (admin-only). Sitemap URL points to the native /wp-sitemap.xml (WP 5.5+).',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const root = await client.request<WPRoot>('/');

      let settings: WPSettings | null = null;
      try {
        settings = await client.request<WPSettings>('/wp/v2/settings');
      } catch (err) {
        if (!(err instanceof WPError) || (err.code !== 'forbidden' && err.code !== 'auth_failed')) {
          throw err;
        }
        // Settings endpoint requires manage_options; fall back to root-only info.
      }

      const url = settings?.url ?? root.url ?? client.config.wp.url;
      const trimmedUrl = url.replace(/\/+$/, '');

      return {
        title: settings?.title ?? root.name ?? null,
        description: settings?.description ?? root.description ?? null,
        url: trimmedUrl,
        admin_email: settings?.email ?? null,
        timezone: settings?.timezone ?? root.timezone_string ?? null,
        gmt_offset: root.gmt_offset ?? null,
        language: settings?.language ?? null,
        date_format: settings?.date_format ?? null,
        time_format: settings?.time_format ?? null,
        start_of_week: settings?.start_of_week ?? null,
        posts_per_page: settings?.posts_per_page ?? null,
        default_category_id: settings?.default_category ?? null,
        default_comment_status: settings?.default_comment_status ?? null,
        default_ping_status: settings?.default_ping_status ?? null,
        sitemap_url: `${trimmedUrl}/wp-sitemap.xml`,
        site_logo_id: root.site_logo || null,
        site_icon_id: root.site_icon || null,
        rest_namespaces: root.namespaces ?? [],
      };
    },
  });
}
