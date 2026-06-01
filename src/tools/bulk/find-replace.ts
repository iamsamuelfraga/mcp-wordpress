import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';
import { confirmTokenForFindReplace } from './helpers/confirm-token.js';

const inputSchema = z
  .object({
    find: z.string().min(1, 'find cannot be empty').max(500),
    replace: z.string().max(500),
    status: z.enum(['publish', 'draft', 'pending', 'private', 'future', 'any']).default('publish'),
    per_page: z.number().int().min(1).max(100).default(50),
    dry_run: z.boolean().default(true),
    confirm: z.string().optional(),
  })
  .strict()
  .refine((v) => v.find !== v.replace, {
    message: 'find and replace cannot be identical (no-op)',
    path: ['replace'],
  });

interface WPPostRaw {
  id: number;
  title: { rendered: string };
  content: { rendered: string; raw?: string; protected: boolean };
  status: string;
  slug: string;
  link: string;
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) {
    count += 1;
    pos += needle.length;
  }
  return count;
}

export function bulkFindReplaceTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_bulk_find_replace',
    description:
      'Find and replace a literal substring across post content. Requires MODE=full. Dry-run by default (returns count + sample of changes). To apply, set dry_run=false and provide the confirm token returned by the dry-run. Operates on rendered post_content only; does not touch titles, excerpts, or meta.',
    toolset: 'bulk',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('bulk');

      const expectedToken = confirmTokenForFindReplace(input.find);

      // Verify confirm token BEFORE doing the work in apply mode.
      if (!input.dry_run) {
        if (input.confirm !== expectedToken) {
          throw new WPError(
            'confirm_required',
            `Apply mode requires confirm="${expectedToken}". Got: ${input.confirm ?? '(missing)'}. Run with dry_run:true first to see the preview.`,
            { expected_confirm: expectedToken }
          );
        }
      }

      // Fetch candidates. We fetch all matching pages until exhausted (capped at 1000 to avoid runaways).
      const candidates: Array<{
        post: WPPostRaw;
        replacements: number;
        before: string;
        after: string;
      }> = [];
      const MAX_PAGES = 20;
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const batch = await client.request<WPPostRaw[]>('/wp/v2/posts', {
          query: {
            status: input.status,
            per_page: input.per_page,
            page,
            context: 'edit',
            search: input.find, // narrow the candidate set with full-text search
          },
        });
        if (!Array.isArray(batch) || batch.length === 0) break;
        for (const post of batch) {
          const content = post.content?.raw ?? post.content?.rendered ?? '';
          const occurrences = countOccurrences(content, input.find);
          if (occurrences === 0) continue;
          const after = content.split(input.find).join(input.replace);
          candidates.push({ post, replacements: occurrences, before: content, after });
        }
        if (batch.length < input.per_page) break;
      }

      // Dry-run: return preview without writing.
      if (input.dry_run) {
        return {
          dry_run: true,
          affected_count: candidates.length,
          total_replacements: candidates.reduce((acc, c) => acc + c.replacements, 0),
          confirm_token: expectedToken,
          sample: candidates.slice(0, 5).map((c) => ({
            id: c.post.id,
            slug: c.post.slug,
            title: c.post.title?.rendered ?? '',
            replacements: c.replacements,
            preview_before: c.before.slice(0, 200),
            preview_after: c.after.slice(0, 200),
          })),
        };
      }

      // Apply.
      const startedAt = Date.now();
      const results: Array<{ id: number; ok: boolean; replacements: number; error?: string }> = [];
      for (const c of candidates) {
        try {
          await client.request(`/wp/v2/posts/${c.post.id}`, {
            method: 'POST',
            body: { content: c.after },
            cacheInvalidatePrefixes: ['/wp/v2/posts'],
          });
          results.push({ id: c.post.id, ok: true, replacements: c.replacements });
        } catch (err) {
          results.push({
            id: c.post.id,
            ok: false,
            replacements: 0,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      const applied = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok).length;

      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_bulk_find_replace',
        mode: client.config.mode,
        params: {
          find_length: input.find.length,
          status: input.status,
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
        total_replacements: results.reduce((acc, r) => acc + (r.ok ? r.replacements : 0), 0),
        results,
      };
    },
  });
}
