# mcp-wordpress — Plan 9: Bulk Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 2 bulk operation tools: `wp_bulk_find_replace` (find/replace substring across post content) and `wp_bulk_update_seo` (apply the same SEO meta to many posts). Both default to dry-run (no writes), both require explicit confirm tokens, both stream through with rate-limiting via the existing WPClient.

**Architecture:** Both tools share the same shape: (1) query a list of candidates, (2) compute the proposed change per candidate, (3) if `dry_run=true` (default) return the preview, (4) if `dry_run=false` and `confirm` token matches, iterate sequentially through candidates and write through WPClient. The existing rate limiter handles request pacing.

**Tech Stack:** Same as prior plans. No new dependencies.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 5 (safety model) and section 6 (bulk category).

**Out of scope:**
- Bulk delete (too dangerous — users can iterate `wp_posts_delete` with confirm tokens themselves)
- Bulk taxonomy assignment (low priority — single tool already exists)
- Regex find/replace (v1.5 — string literals only in v1 to keep blast radius predictable)

**Safety model:**
- Both tools require `MODE=full` (no shortcut from `safe`).
- `dry_run` defaults to `true`. The dry-run returns: count of affected posts, sample of up to 5 changes with before/after diff, total elapsed time.
- `confirm` token format: `BULK_<TOOL>_<FILTER_HASH>`. For `wp_bulk_find_replace`, the token is `BULK_FIND_REPLACE_<find_hash>` where `find_hash` is the first 8 chars of `sha256(find_string)`. For `wp_bulk_update_seo`, it's `BULK_UPDATE_SEO_<filter_hash>` where filter_hash is `sha256(JSON.stringify(filter))` first 8 chars. The dry-run response includes the exact confirm token to use.
- Per-post failures during apply are logged to audit but do NOT abort the batch. The final response includes a per-post success/failure breakdown.

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/tools/bulk/
│   ├── index.ts                       # NEW — bulk factory
│   ├── helpers/
│   │   └── confirm-token.ts           # NEW — sha256-based confirm tokens
│   ├── find-replace.ts                # NEW
│   └── update-seo.ts                  # NEW
├── src/tools/index.ts                 # MODIFIED — register bulk toolset
└── tests/unit/
    ├── tools/
    │   ├── bulk-find-replace.test.ts  # NEW
    │   └── bulk-update-seo.test.ts    # NEW
    └── bulk/
        └── confirm-token.test.ts      # NEW
```

---

## Task 1: Confirm token helper + tests

**Files:**
- Create: `src/tools/bulk/helpers/confirm-token.ts`, `tests/unit/bulk/confirm-token.test.ts`

- [ ] **Step 1.1: Write the failing test**

```ts
// tests/unit/bulk/confirm-token.test.ts
import { describe, it, expect } from 'vitest';
import { confirmTokenForFindReplace, confirmTokenForBulkSeo } from '../../../src/tools/bulk/helpers/confirm-token.js';

describe('confirmTokenForFindReplace', () => {
  it('produces a deterministic token from the find string', () => {
    const a = confirmTokenForFindReplace('hello world');
    const b = confirmTokenForFindReplace('hello world');
    expect(a).toBe(b);
    expect(a).toMatch(/^BULK_FIND_REPLACE_[a-f0-9]{8}$/);
  });

  it('different inputs produce different tokens', () => {
    expect(confirmTokenForFindReplace('a')).not.toBe(confirmTokenForFindReplace('b'));
  });
});

describe('confirmTokenForBulkSeo', () => {
  it('produces a deterministic token from a filter object', () => {
    const a = confirmTokenForBulkSeo({ status: 'publish', category: 5 });
    const b = confirmTokenForBulkSeo({ category: 5, status: 'publish' }); // different key order
    expect(a).toBe(b);
    expect(a).toMatch(/^BULK_UPDATE_SEO_[a-f0-9]{8}$/);
  });

  it('different filters produce different tokens', () => {
    expect(confirmTokenForBulkSeo({ category: 1 })).not.toBe(confirmTokenForBulkSeo({ category: 2 }));
  });
});
```

- [ ] **Step 1.2: Run, see fail**

```bash
npx vitest run tests/unit/bulk/confirm-token.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 1.3: Implement `src/tools/bulk/helpers/confirm-token.ts`**

```ts
import { createHash } from 'node:crypto';

function sha256Short(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 8);
}

function canonicalJSON(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonicalJSON).join(',') + ']';
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return (
    '{' +
    keys
      .map((k) => JSON.stringify(k) + ':' + canonicalJSON((obj as Record<string, unknown>)[k]))
      .join(',') +
    '}'
  );
}

export function confirmTokenForFindReplace(find: string): string {
  return `BULK_FIND_REPLACE_${sha256Short(find)}`;
}

export function confirmTokenForBulkSeo(filter: Record<string, unknown>): string {
  return `BULK_UPDATE_SEO_${sha256Short(canonicalJSON(filter))}`;
}
```

- [ ] **Step 1.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 1.5: Commit**

```bash
git add src/tools/bulk/helpers/confirm-token.ts tests/unit/bulk/confirm-token.test.ts
git commit -m "feat(tools/bulk): sha256-based confirm token generator for find_replace and update_seo"
```

---

## Task 2: `wp_bulk_find_replace`

**Files:**
- Create: `src/tools/bulk/find-replace.ts`, `tests/unit/tools/bulk-find-replace.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/tools/bulk-find-replace.test.ts
import { describe, it, expect, vi } from 'vitest';
import { bulkFindReplaceTool } from '../../../src/tools/bulk/find-replace.js';
import type { WPClient } from '../../../src/wp-client.js';
import { confirmTokenForFindReplace } from '../../../src/tools/bulk/helpers/confirm-token.js';

const samplePosts = [
  {
    id: 1,
    title: { rendered: 'A' },
    content: { rendered: '<p>Hello old text here</p>', raw: '<p>Hello old text here</p>', protected: false },
    status: 'publish',
    slug: 'a',
    link: 'https://example.com/a',
  },
  {
    id: 2,
    title: { rendered: 'B' },
    content: { rendered: '<p>No match</p>', raw: '<p>No match</p>', protected: false },
    status: 'publish',
    slug: 'b',
    link: 'https://example.com/b',
  },
  {
    id: 3,
    title: { rendered: 'C' },
    content: { rendered: '<p>old text x2 old text</p>', raw: '<p>old text x2 old text</p>', protected: false },
    status: 'publish',
    slug: 'c',
    link: 'https://example.com/c',
  },
];

function mockClient(): {
  client: WPClient;
  request: ReturnType<typeof vi.fn>;
} {
  const request = vi.fn(async (path: string, opts?: { method?: string; body?: { content?: string } }) => {
    if (path.includes('/wp/v2/posts/') && opts?.method === 'POST') {
      const idMatch = path.match(/\/posts\/(\d+)$/);
      const id = idMatch ? Number(idMatch[1]) : 0;
      const post = samplePosts.find((p) => p.id === id);
      return { ...post, content: { rendered: opts.body?.content ?? '', raw: opts.body?.content ?? '', protected: false } };
    }
    return samplePosts;
  });
  const client = {
    request,
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'full' },
  } as unknown as WPClient;
  return { client, request };
}

describe('wp_bulk_find_replace', () => {
  it('dry-run reports candidates without writing', async () => {
    const { client, request } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        dry_run: boolean;
        affected_count: number;
        confirm_token: string;
        sample: Array<{ id: number; replacements: number }>;
      };
      expect(data.dry_run).toBe(true);
      expect(data.affected_count).toBe(2); // posts 1 and 3 match
      expect(data.confirm_token).toBe(confirmTokenForFindReplace('old text'));
      expect(data.sample.find((s) => s.id === 1)?.replacements).toBe(1);
      expect(data.sample.find((s) => s.id === 3)?.replacements).toBe(2);
    }
    // No POST calls in dry run
    const writes = request.mock.calls.filter((c) => c[1]?.method === 'POST');
    expect(writes).toHaveLength(0);
  });

  it('apply mode (dry_run=false) writes only matching posts', async () => {
    const { client, request } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
      dry_run: false,
      confirm: confirmTokenForFindReplace('old text'),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { applied: number; failed: number };
      expect(data.applied).toBe(2);
      expect(data.failed).toBe(0);
    }
    const writes = request.mock.calls.filter((c) => c[1]?.method === 'POST');
    expect(writes).toHaveLength(2);
    expect(writes[0][1].body.content).toContain('new text');
    expect(writes[0][1].body.content).not.toContain('old text');
  });

  it('apply mode without correct confirm token errors confirm_required', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({
      find: 'old text',
      replace: 'new text',
      dry_run: false,
      confirm: 'WRONG',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('requires bulk tier (MODE=full)', async () => {
    const { client } = mockClient();
    await bulkFindReplaceTool(client).handler({ find: 'x', replace: 'y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('bulk');
  });

  it('rejects empty find string', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({ find: '', replace: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects find equal to replace (no-op)', async () => {
    const { client } = mockClient();
    const result = await bulkFindReplaceTool(client).handler({ find: 'same', replace: 'same' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 2.2: Run, see fail**

- [ ] **Step 2.3: Implement `src/tools/bulk/find-replace.ts`**

```ts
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
      const candidates: Array<{ post: WPPostRaw; replacements: number; before: string; after: string }> = [];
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
        params: { find_length: input.find.length, status: input.status, affected: candidates.length },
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
```

- [ ] **Step 2.4: Run, see green**

Expected: 6 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/tools/bulk/find-replace.ts tests/unit/tools/bulk-find-replace.test.ts
git commit -m "feat(tools/bulk): wp_bulk_find_replace with dry-run and sha256 confirm token"
```

---

## Task 3: `wp_bulk_update_seo`

**Files:**
- Create: `src/tools/bulk/update-seo.ts`, `tests/unit/tools/bulk-update-seo.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/tools/bulk-update-seo.test.ts
import { describe, it, expect, vi } from 'vitest';
import { bulkUpdateSeoTool } from '../../../src/tools/bulk/update-seo.js';
import type { WPClient } from '../../../src/wp-client.js';
import { confirmTokenForBulkSeo } from '../../../src/tools/bulk/helpers/confirm-token.js';

const samplePosts = [
  { id: 1, title: { rendered: 'A' }, status: 'publish', slug: 'a', link: 'https://example.com/a' },
  { id: 2, title: { rendered: 'B' }, status: 'publish', slug: 'b', link: 'https://example.com/b' },
  { id: 3, title: { rendered: 'C' }, status: 'publish', slug: 'c', link: 'https://example.com/c' },
];

function mockClient(): {
  client: WPClient;
  setMeta: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
} {
  const setMeta = vi.fn().mockResolvedValue({ description: 'D' });
  const request = vi.fn(async () => samplePosts);
  const client = {
    request,
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'full' },
    getSeoProvider: vi.fn().mockResolvedValue({
      name: 'bridge',
      capabilities: () => ({
        supports_json_ld: true,
        supports_robots_per_post: true,
        supports_canonical_override: true,
        supports_breadcrumbs: false,
        notes: [],
      }),
      getMeta: vi.fn(),
      setMeta,
    }),
  } as unknown as WPClient;
  return { client, setMeta, request };
}

describe('wp_bulk_update_seo', () => {
  it('dry-run lists candidates without writing', async () => {
    const { client, setMeta } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        dry_run: boolean;
        affected_count: number;
        confirm_token: string;
      };
      expect(data.dry_run).toBe(true);
      expect(data.affected_count).toBe(3);
      expect(data.confirm_token).toBe(confirmTokenForBulkSeo({ status: 'publish' }));
    }
    expect(setMeta).not.toHaveBeenCalled();
  });

  it('apply mode writes meta via active provider per post', async () => {
    const { client, setMeta } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
      dry_run: false,
      confirm: confirmTokenForBulkSeo({ status: 'publish' }),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { applied: number; failed: number };
      expect(data.applied).toBe(3);
    }
    expect(setMeta).toHaveBeenCalledTimes(3);
    expect(setMeta).toHaveBeenCalledWith(1, { description: 'D' });
    expect(setMeta).toHaveBeenCalledWith(3, { description: 'D' });
  });

  it('apply mode without correct confirm token errors confirm_required', async () => {
    const { client } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
      dry_run: false,
      confirm: 'NOPE',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('requires bulk tier', async () => {
    const { client } = mockClient();
    await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('bulk');
  });

  it('rejects empty meta', async () => {
    const { client } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: {},
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 3.2: Run, see fail**

- [ ] **Step 3.3: Implement `src/tools/bulk/update-seo.ts`**

```ts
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
      const expectedToken = confirmTokenForBulkSeo(input.filter as Record<string, unknown>);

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
        params: { filter: input.filter, meta_fields: Object.keys(input.meta), affected: candidates.length },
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
```

- [ ] **Step 3.4: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/tools/bulk/update-seo.ts tests/unit/tools/bulk-update-seo.test.ts
git commit -m "feat(tools/bulk): wp_bulk_update_seo applies SEO meta across filtered posts"
```

---

## Task 4: Bulk toolset factory + register

**Files:**
- Create: `src/tools/bulk/index.ts`
- Modify: `src/tools/index.ts`

- [ ] **Step 4.1: Create `src/tools/bulk/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { bulkFindReplaceTool } from './find-replace.js';
import { bulkUpdateSeoTool } from './update-seo.js';

export function getBulkTools(client: WPClient): ToolDefinition[] {
  return [bulkFindReplaceTool(client), bulkUpdateSeoTool(client)];
}
```

- [ ] **Step 4.2: Update `src/tools/index.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';
import { getPagesTools } from './pages/index.js';
import { getMediaTools } from './media/index.js';
import { getTaxonomiesTools } from './taxonomies/index.js';
import { getSearchTools } from './search/index.js';
import { getSeoTools } from './seo/index.js';
import { getBulkTools } from './bulk/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));
  if (allowed.has('pages')) tools.push(...getPagesTools(client));
  if (allowed.has('media')) tools.push(...getMediaTools(client));
  if (allowed.has('taxonomies')) tools.push(...getTaxonomiesTools(client));
  if (allowed.has('search')) tools.push(...getSearchTools(client));
  if (allowed.has('seo')) tools.push(...getSeoTools(client));
  if (allowed.has('bulk')) tools.push(...getBulkTools(client));

  return tools;
}
```

- [ ] **Step 4.3: Full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

All clean. Expected: **184 + 4 + 6 + 5 = 199 tests**.

- [ ] **Step 4.4: Smoke test** (Node 22)

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names)); print([n for n in names if n.startswith('wp_bulk')])"
```

Expected: count is `29` (27 + 2); bulk names: `['wp_bulk_find_replace', 'wp_bulk_update_seo']`.

- [ ] **Step 4.5: Commit**

```bash
git add src/tools/bulk/index.ts src/tools/index.ts
git commit -m "feat(tools): register bulk toolset (2 tools) in central registry"
```

---

## Task 5: README + tag v0.8.0-bulk

**Files:**
- Modify: `README.md`

- [ ] **Step 5.1: Update README**

Change `## v0.7 — what works today` to `## v0.8 — what works today`, and after the SEO section, append:

```markdown

### Bulk operations (MODE=full)
- `wp_bulk_find_replace` — find/replace literal substring across post content. Dry-run by default; apply with confirm token.
- `wp_bulk_update_seo` — apply same SEO meta to many posts via active provider. Dry-run by default; apply with confirm token.

Both bulk tools require `MODE=full` (set `MODE=full` env var). The dry-run response includes the exact `confirm_token` you need to pass to actually apply the change.
```

- [ ] **Step 5.2: Final QA**

```bash
npm run lint && npm run type-check && npm test && npm run build
```

All clean. 199 tests passing.

- [ ] **Step 5.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: update README with v0.8 bulk operations"

git tag -a v0.8.0-bulk -m "Bulk milestone: find_replace + update_seo with dry-run + confirm tokens (2 tools)"
git tag --list
```

---

## Done with Plan 9

At this point you have:
- 29 tools total (1 system + 8 posts + 5 pages + 4 media + 5 taxonomies + 1 search + 3 SEO + 2 bulk)
- 199 unit tests passing
- Tag `v0.8.0-bulk`

## Roadmap of follow-up plans

- **Plan 8** — Analyzers + `wp_seo_analyze_post` + `wp_seo_suggest_internal_links` (2 tools) — the BIG one, deserves its own fresh session
- **Plan 10** — System tools (2 tools): get_site_info + detect_page_builder, CI/CD with semantic-release, npm v1.0.0 release
