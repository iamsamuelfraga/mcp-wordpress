import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import type { SEOMeta } from '../../seo/provider.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const metaSchema = z
  .object({
    title: z.string().max(200).optional(),
    description: z.string().max(500).optional(),
    og_title: z.string().max(200).optional(),
    og_description: z.string().max(500).optional(),
    og_image: z.string().url().optional(),
    og_type: z.enum(['article', 'website']).optional(),
    twitter_card: z.enum(['summary', 'summary_large_image']).optional(),
    canonical: z.string().url().optional(),
    robots: z
      .object({
        noindex: z.boolean().optional(),
        nofollow: z.boolean().optional(),
        noarchive: z.boolean().optional(),
        nosnippet: z.boolean().optional(),
        noimageindex: z.boolean().optional(),
      })
      .optional(),
    json_ld_article: z.record(z.unknown()).optional(),
    focus_keyword: z.string().max(100).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'meta object cannot be empty — provide at least one field',
  });

const inputSchema = z
  .object({
    post_id: z.number().int().positive(),
    meta: metaSchema,
  })
  .strict();

export function seoSetMetaTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_set_meta',
    description:
      'Write SEO meta for a post via the active provider. Pass any subset of: title, description, og_title, og_description, og_image (URL), og_type, twitter_card, canonical (URL), robots ({noindex,nofollow,noarchive,nosnippet,noimageindex}), json_ld_article (object), focus_keyword. Fields not supported by the active provider are silently ignored — call wp_seo_detect_provider to know which features apply.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const provider = await client.getSeoProvider();
      const startedAt = Date.now();
      const updated = await provider.setMeta(input.post_id, input.meta as Partial<SEOMeta>);
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_seo_set_meta',
        mode: client.config.mode,
        params: {
          post_id: input.post_id,
          fields: Object.keys(input.meta),
          provider: provider.name,
        },
        result: { ok: true, data: { post_id: input.post_id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return {
        post_id: input.post_id,
        provider: provider.name,
        meta: updated,
      };
    },
  });
}
