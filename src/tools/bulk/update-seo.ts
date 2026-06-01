import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';
import { confirmTokenForBulkSeo } from './helpers/confirm-token.js';
import type { SEOMeta } from '../../seo/provider.js';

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
    focus_keyword: z.string().max(100).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'meta cannot be empty' });

const filterSchema = z
  .object({
    status: z.enum(['publish', 'draft', 'pending', 'private', 'future', 'any']).default('publish'),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    author: z.number().int().positive().optional(),
    search: z.string().optional(),
    after: z.string().datetime({ offset: true }).optional(),
    before: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

const inputSchema = z
  .object({
    filter: filterSchema,
    meta: metaSchema,
    per_page: z.number().int().min(1).max(100).default(50),
    dry_run: z.boolean().default(true),
    confirm: z.string().optional(),
  })
  .strict();

interface WPPostRaw {
  id: number;
  title: { rendered: string };
  status: string;
  slug: string;
  link: string;
}

export function bulkUpdateSeoTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_bulk_update_seo',
    description:
      'Apply the same SEO meta to many posts at once. Requires MODE=full. Dry-run by default (returns count + sample). To apply, set dry_run=false with the confirm token from dry-run. Writes via the active SEO provider — fields unsupported by the provider are silently dropped.',
    toolset: 'bulk',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('bulk');

      // Compute confirm token from filter (provider-agnostic so the token is stable).
      const expectedToken = confirmTokenForBulkSeo(input.filter);

      if (!input.dry_run) {
        if (input.confirm !== expectedToken) {
          throw new WPError(
            'confirm_required',
            `Apply mode requires confirm="${expectedToken}". Got: ${input.confirm ?? '(missing)'}. Run with dry_run:true first.`,
            { expected_confirm: expectedToken }
          );
        }
      }

      // Collect candidates across pages.
      const candidates: WPPostRaw[] = [];
      const MAX_PAGES = 20;
      const filterQuery: Record<string, string | number | boolean | undefined> = {
        status: input.filter.status,
        per_page: input.per_page,
      };
      if (input.filter.categories) filterQuery.categories = input.filter.categories.join(',');
      if (input.filter.tags) filterQuery.tags = input.filter.tags.join(',');
      if (input.filter.author) filterQuery.author = input.filter.author;
      if (input.filter.search) filterQuery.search = input.filter.search;
      if (input.filter.after) filterQuery.after = input.filter.after;
      if (input.filter.before) filterQuery.before = input.filter.before;

      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const batch = await client.request<WPPostRaw[]>('/wp/v2/posts', {
          query: { ...filterQuery, page },
        });
        if (!Array.isArray(batch) || batch.length === 0) break;
        candidates.push(...batch);
        if (batch.length < input.per_page) break;
      }

      // Dry-run.
      if (input.dry_run) {
        return {
          dry_run: true,
          affected_count: candidates.length,
          confirm_token: expectedToken,
          meta: input.meta,
          sample: candidates.slice(0, 5).map((p) => ({
            id: p.id,
            slug: p.slug,
            title: p.title?.rendered ?? '',
            link: p.link,
          })),
        };
      }

      // Apply.
      const provider = await client.getSeoProvider();
      const startedAt = Date.now();
      const results: Array<{ id: number; ok: boolean; error?: string }> = [];
      for (const post of candidates) {
        try {
          await provider.setMeta(post.id, input.meta as Partial<SEOMeta>);
          results.push({ id: post.id, ok: true });
        } catch (err) {
          results.push({
            id: post.id,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      const applied = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok).length;

      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_bulk_update_seo',
        mode: client.config.mode,
        params: {
          filter: input.filter,
          meta_fields: Object.keys(input.meta),
          affected: candidates.length,
        },
        result: { ok: true, data: { applied, failed } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });

      return {
        dry_run: false,
        applied,
        failed,
        provider: provider.name,
        results,
      };
    },
  });
}
