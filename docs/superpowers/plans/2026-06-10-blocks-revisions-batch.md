# mcp-wordpress — Plan 12: Reusable Blocks + Revisions + Batch + Settings + Media Completeness

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 13 tools filling smaller but valuable gaps: reusable blocks (5), revisions detail+restore for posts and pages (4), media completeness (get + update — 2), settings UPDATE (1), batch API wrapper (1).

**Architecture:** Same patterns. New toolset `blocks` for the WP `wp_block` post type. Extends existing `posts`, `pages`, `media`, `system` toolsets with the missing operations. The batch tool is its own toolset `batch`.

**Tech Stack:** Same as prior plans. No new dependencies.

**Spec reference:** based on the API gap analysis in this conversation.

**Out of scope:** themes, plugins manage, menus, FSE, fonts (Plan 13+).

---

## File structure created/modified

```
mcp-wordpress/
├── src/tools/
│   ├── blocks/                          # NEW toolset
│   │   ├── index.ts, helpers/normalize.ts
│   │   ├── list.ts, get.ts, create.ts, update.ts, delete.ts  (5)
│   ├── posts/
│   │   ├── get-revision.ts              # NEW
│   │   └── restore-revision.ts          # NEW
│   ├── pages/
│   │   ├── get-revisions.ts             # NEW (was missing from Plan 3)
│   │   ├── get-revision.ts              # NEW
│   │   └── restore-revision.ts          # NEW
│   ├── media/
│   │   ├── get.ts                       # NEW
│   │   └── update.ts                    # NEW
│   ├── system/
│   │   └── update-site-settings.ts      # NEW
│   ├── batch/                           # NEW toolset
│   │   ├── index.ts
│   │   └── batch.ts                     # wp_batch (1)
│   └── index.ts                         # MODIFIED — register blocks + batch
└── src/config.ts                        # MODIFIED — add 'blocks','batch' to VALID_TOOLSETS
```

---

## Task 1: Config — add new toolset names

**Files:** `src/config.ts`, `src/types.ts`

- [ ] **Step 1.1:** Update `VALID_TOOLSETS` in `src/config.ts` (append `'blocks', 'batch'`).
- [ ] **Step 1.2:** Update `Toolset` type in `src/types.ts` (append `| 'blocks' | 'batch'`).
- [ ] **Step 1.3:** Run `npx vitest run tests/unit/config.test.ts` — 8 tests still pass.
- [ ] **Step 1.4:** Commit:

```bash
git add src/config.ts src/types.ts
git commit -m "feat(config): register blocks + batch toolset names"
```

---

## Task 2: Blocks (reusable blocks) — list + get + create + update + delete

The WP reusable blocks endpoint is `/wp/v2/blocks` (post type `wp_block`). Same shape as posts. Sequential tasks following exact patterns from Plan 3 (pages).

- [ ] **Step 2.1: Helper `src/tools/blocks/helpers/normalize.ts`:**

```ts
export interface WPBlock {
  id: number;
  date: string; modified: string;
  slug: string; status: string;
  type: string; link: string;
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string; protected: boolean };
  meta?: Record<string, unknown>;
}

export interface NormalizedBlock {
  id: number; date: string; modified: string;
  slug: string; status: string; link: string;
  title: string; content: string;
}

export function normalizeBlock(b: WPBlock, opts: { includeContent?: boolean } = {}): NormalizedBlock {
  return {
    id: b.id, date: b.date, modified: b.modified,
    slug: b.slug, status: b.status, link: b.link,
    title: b.title?.rendered ?? '',
    content: opts.includeContent ? (b.content?.rendered ?? '') : '',
  };
}
```

- [ ] **Step 2.2: `wp_blocks_list` tests + impl. Tests (3: returns blocks, filters by search, requires read):**

```ts
// tests/unit/tools/blocks-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import { blocksListTool } from '../../../src/tools/blocks/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 1, date: '', modified: '', slug: 'cta', status: 'publish', type: 'wp_block', link: '', title: { rendered: 'CTA' }, content: { rendered: '<!-- wp:button -->', protected: false } };

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_blocks_list', () => {
  it('returns blocks', async () => {
    const client = mockClient([sample]);
    const result = await blocksListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { blocks: Array<{ id: number; title: string }> };
      expect(data.blocks[0]).toMatchObject({ id: 1, title: 'CTA' });
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/blocks');
  });

  it('forwards search', async () => {
    const client = mockClient([]);
    await blocksListTool(client).handler({ search: 'cta' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'cta' });
  });

  it('requires read', async () => {
    const client = mockClient([]);
    await blocksListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/blocks/list.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z.object({
  search: z.string().optional(),
  status: z.enum(['publish', 'draft', 'pending', 'private', 'any']).default('publish'),
  per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
  page: z.number().int().min(1).default(1),
  orderby: z.enum(['date', 'modified', 'title', 'id']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();

export function blocksListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_list',
    description: 'List reusable Gutenberg blocks (post type wp_block). These are user-created reusable block compositions, used to insert the same content across multiple posts/pages.',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        status: input.status, per_page: input.per_page, page: input.page,
        orderby: input.orderby, order: input.order,
      };
      if (input.search) query.search = input.search;
      const blocks = await client.request<WPBlock[]>('/wp/v2/blocks', { query });
      return { count: blocks.length, blocks: blocks.map((b) => normalizeBlock(b)) };
    },
  });
}
```

- [ ] **Step 2.3: `wp_blocks_get`** — tests (2: returns block with content, calls correct endpoint):

```ts
// tests/unit/tools/blocks-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import { blocksGetTool } from '../../../src/tools/blocks/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 1, date: '', modified: '', slug: 'cta', status: 'publish', type: 'wp_block', link: '', title: { rendered: 'CTA', raw: 'CTA' }, content: { rendered: '<!-- wp:button -->', raw: '<!-- wp:button -->', protected: false } };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_blocks_get', () => {
  it('returns block with content', async () => {
    const client = mockClient();
    const result = await blocksGetTool(client).handler({ id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.content).toContain('wp:button');
    }
  });

  it('calls /wp/v2/blocks/1', async () => {
    const client = mockClient();
    await blocksGetTool(client).handler({ id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/blocks/1');
  });
});
```

```ts
// src/tools/blocks/get.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  context: z.enum(['view', 'edit', 'embed']).default('edit'),
}).strict();

export function blocksGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_get',
    description: 'Fetch a single reusable block by id with full content (Gutenberg block markup).',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const block = await client.request<WPBlock>(`/wp/v2/blocks/${input.id}`, { query: { context: input.context } });
      return normalizeBlock(block, { includeContent: true });
    },
  });
}
```

- [ ] **Step 2.4: `wp_blocks_create`** — tests (4: creates, requires write-safe, audits, rejects empty title):

```ts
// tests/unit/tools/blocks-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import { blocksCreateTool } from '../../../src/tools/blocks/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = { id: 99, date: '', modified: '', slug: 'new', status: 'publish', type: 'wp_block', link: '', title: { rendered: 'New' }, content: { rendered: '<!-- wp:paragraph -->Hi<!-- /wp:paragraph -->', protected: false } };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(created),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; body: Record<string, unknown> } }

describe('wp_blocks_create', () => {
  it('creates a reusable block', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({ title: 'New', content: '<!-- wp:paragraph -->Hi<!-- /wp:paragraph -->' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/blocks');
    expect(call[1].method).toBe('POST');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({ title: 'X', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_blocks_create');
  });

  it('rejects empty title', async () => {
    const client = mockClient();
    const result = await blocksCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/blocks/create.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z.object({
  title: z.string().min(1).max(300),
  content: z.string().min(1),
  status: z.enum(['publish', 'draft', 'pending', 'private']).default('publish'),
  slug: z.string().optional(),
}).strict();

export function blocksCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_create',
    description: 'Create a new reusable block. Content should be Gutenberg block markup (e.g., <!-- wp:paragraph -->text<!-- /wp:paragraph -->). Status defaults to publish (reusable blocks are typically immediately available for embedding).',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPBlock>('/wp/v2/blocks', {
        method: 'POST', body: input,
        cacheInvalidatePrefixes: ['/wp/v2/blocks'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_blocks_create', mode: client.config.mode,
        params: { title: input.title },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeBlock(created, { includeContent: true });
    },
  });
}
```

- [ ] **Step 2.5: `wp_blocks_update`** — partial update, similar pattern to posts_update. Tests (3: partial update, requires write-safe, rejects empty patch):

```ts
// tests/unit/tools/blocks-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import { blocksUpdateTool } from '../../../src/tools/blocks/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 1, date: '', modified: '', slug: 'cta', status: 'publish', type: 'wp_block', link: '', title: { rendered: 'Updated' }, content: { rendered: '', protected: false } };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(updated),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; body: Record<string, unknown> } }

describe('wp_blocks_update', () => {
  it('updates title only', async () => {
    const client = mockClient();
    await blocksUpdateTool(client).handler({ id: 1, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/blocks/1');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await blocksUpdateTool(client).handler({ id: 1, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await blocksUpdateTool(client).handler({ id: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/blocks/update.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeBlock, type WPBlock } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(300).optional(),
  content: z.string().min(1).optional(),
  status: z.enum(['publish', 'draft', 'pending', 'private']).optional(),
  slug: z.string().optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function blocksUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_update',
    description: 'Partially update a reusable block. NOTE: editing a reusable block updates its content in every post/page that uses it.',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPBlock>(`/wp/v2/blocks/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/blocks'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_blocks_update', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeBlock(updated, { includeContent: true });
    },
  });
}
```

- [ ] **Step 2.6: `wp_blocks_delete`** — same pattern as posts_delete (trash + force+confirm). Tests (3: trash by default, force+confirm, audits):

```ts
// tests/unit/tools/blocks-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import { blocksDeleteTool } from '../../../src/tools/blocks/delete.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue({ deleted: true }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; query: Record<string, unknown> } }

describe('wp_blocks_delete', () => {
  it('trashes by default', async () => {
    const client = mockClient();
    await blocksDeleteTool(client).handler({ id: 5 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/blocks/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('force requires confirm', async () => {
    const client = mockClient();
    const result = await blocksDeleteTool(client).handler({ id: 5, force: true, confirm: 'NOPE' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits', async () => {
    const client = mockClient();
    await blocksDeleteTool(client).handler({ id: 5 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_blocks_delete');
  });
});
```

```ts
// src/tools/blocks/delete.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  force: z.boolean().default(false),
  confirm: z.string().optional(),
}).strict();

export function blocksDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_blocks_delete',
    description: 'Delete a reusable block. Default trash. force=true with confirm="DELETE_PERMANENTLY_<id>" hard-deletes (MODE=full). WARNING: posts/pages referencing this block will show an empty block placeholder.',
    toolset: 'blocks',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      if (input.force) {
        const expected = `DELETE_PERMANENTLY_${input.id}`;
        if (input.confirm !== expected) {
          throw new WPError('confirm_required', `Hard delete requires confirm="${expected}". Got: ${input.confirm ?? '(missing)'}`, { expected_confirm: expected });
        }
        client.modeGuard.require('hard-delete');
      } else {
        client.modeGuard.require('delete-trash');
      }
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/blocks/${input.id}`, {
        method: 'DELETE', query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/blocks'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_blocks_delete', mode: client.config.mode,
        params: { id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: input.id, force: input.force, deleted: true };
    },
  });
}
```

- [ ] **Step 2.7: Factory + register `src/tools/blocks/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { blocksListTool } from './list.js';
import { blocksGetTool } from './get.js';
import { blocksCreateTool } from './create.js';
import { blocksUpdateTool } from './update.js';
import { blocksDeleteTool } from './delete.js';

export function getBlocksTools(client: WPClient): ToolDefinition[] {
  return [blocksListTool(client), blocksGetTool(client), blocksCreateTool(client), blocksUpdateTool(client), blocksDeleteTool(client)];
}
```

- [ ] **Step 2.8: Register in `src/tools/index.ts`** — `if (allowed.has('blocks')) tools.push(...getBlocksTools(client));`

- [ ] **Step 2.9: Commit:**
```bash
git add src/tools/blocks/ tests/unit/tools/blocks-*.test.ts src/tools/index.ts
git commit -m "feat(tools/blocks): reusable Gutenberg blocks CRUD (5 tools)"
```

---

## Task 3: Posts — get_revision + restore_revision

**Files:** `src/tools/posts/get-revision.ts`, `src/tools/posts/restore-revision.ts`, modify `src/tools/posts/index.ts`, 2 test files

- [ ] **Step 3.1: `wp_posts_get_revision`** — fetch ONE specific revision with full content. Tests (2: returns revision with content, calls correct endpoint):

```ts
// tests/unit/tools/posts-get-revision.test.ts
import { describe, it, expect, vi } from 'vitest';
import { postsGetRevisionTool } from '../../../src/tools/posts/get-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 101, parent: 100, date: '', modified: '', slug: '100-rev1', author: 1, title: { rendered: 'V1' }, excerpt: { rendered: '' }, content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' } };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get_revision', () => {
  it('returns revision with content', async () => {
    const client = mockClient();
    const result = await postsGetRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.content).toContain('v1');
    }
  });

  it('calls /wp/v2/posts/100/revisions/101', async () => {
    const client = mockClient();
    await postsGetRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/100/revisions/101');
  });
});
```

```ts
// src/tools/posts/get-revision.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_id: z.number().int().positive(),
  revision_id: z.number().int().positive(),
}).strict();

interface WPRevision {
  id: number; parent: number; date: string; modified: string;
  author: number; slug: string;
  title: { rendered: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string };
}

export function postsGetRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_get_revision',
    description: 'Fetch a single revision of a post by id. Use wp_posts_get_revisions to list revisions, then this to read a specific one\'s content for diffing or restoration.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const r = await client.request<WPRevision>(`/wp/v2/posts/${input.post_id}/revisions/${input.revision_id}`);
      return {
        id: r.id, parent_post_id: r.parent,
        date: r.date, modified: r.modified, author_id: r.author,
        title: r.title?.rendered ?? '',
        content: r.content?.rendered ?? '',
        excerpt: r.excerpt?.rendered ?? '',
      };
    },
  });
}
```

- [ ] **Step 3.2: `wp_posts_restore_revision`** — copies revision content into the parent post via `wp_posts_update`. Tests (3: restores, requires write-safe, audits):

```ts
// tests/unit/tools/posts-restore-revision.test.ts
import { describe, it, expect, vi } from 'vitest';
import { postsRestoreRevisionTool } from '../../../src/tools/posts/restore-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const revision = { id: 101, parent: 100, date: '', modified: '', slug: '100-rev1', author: 1, title: { rendered: 'V1', raw: 'V1' }, excerpt: { rendered: 'ex1', raw: 'ex1' }, content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' } };
const updated = { id: 100, title: { rendered: 'V1' }, content: { rendered: '<p>v1</p>', protected: false }, status: 'publish' };

function mockClient(): WPClient {
  return {
    request: vi.fn(async (path: string, opts?: { method?: string }) => {
      if (path.includes('/revisions/')) return revision;
      if (opts?.method === 'POST') return updated;
      return null;
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method?: string; body?: Record<string, unknown> } }

describe('wp_posts_restore_revision', () => {
  it('restores the revision content to the parent post', async () => {
    const client = mockClient();
    const result = await postsRestoreRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    // call 1: GET revision; call 2: POST update parent
    const updateCall = req.mock.calls[1] as unknown as RequestCall;
    expect(updateCall[0]).toBe('/wp/v2/posts/100');
    expect(updateCall[1].method).toBe('POST');
    expect(updateCall[1].body).toMatchObject({ title: 'V1' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await postsRestoreRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await postsRestoreRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_posts_restore_revision');
  });
});
```

```ts
// src/tools/posts/restore-revision.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_id: z.number().int().positive(),
  revision_id: z.number().int().positive(),
}).strict();

interface WPRevisionEdit {
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string; raw?: string };
}

interface WPPostShort { id: number; status: string; }

export function postsRestoreRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_restore_revision',
    description: 'Restore a previous revision of a post. Reads the revision content + title + excerpt, then writes them back to the parent post. The previous state of the parent becomes a new revision automatically.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const rev = await client.request<WPRevisionEdit>(`/wp/v2/posts/${input.post_id}/revisions/${input.revision_id}`);
      const body: Record<string, unknown> = {
        title: rev.title?.raw ?? rev.title?.rendered ?? '',
        content: rev.content?.raw ?? rev.content?.rendered ?? '',
        excerpt: rev.excerpt?.raw ?? rev.excerpt?.rendered ?? '',
      };
      const updated = await client.request<WPPostShort>(`/wp/v2/posts/${input.post_id}`, {
        method: 'POST', body,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_posts_restore_revision', mode: client.config.mode,
        params: { post_id: input.post_id, revision_id: input.revision_id },
        result: { ok: true, data: { post_id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { post_id: updated.id, restored_from_revision_id: input.revision_id };
    },
  });
}
```

- [ ] **Step 3.3: Update `src/tools/posts/index.ts`** to include both new tools.

- [ ] **Step 3.4: Commit:**
```bash
git add src/tools/posts/get-revision.ts src/tools/posts/restore-revision.ts src/tools/posts/index.ts tests/unit/tools/posts-get-revision.test.ts tests/unit/tools/posts-restore-revision.test.ts
git commit -m "feat(tools/posts): get_revision + restore_revision for rollback workflows"
```

---

## Task 4: Pages — get_revisions + get_revision + restore_revision

Pages have the same revisions API but we never added the list tool in Plan 3. Add all three.

**Files:** `src/tools/pages/get-revisions.ts`, `src/tools/pages/get-revision.ts`, `src/tools/pages/restore-revision.ts`, modify `src/tools/pages/index.ts`, 3 test files

- [ ] **Step 4.1: `wp_pages_get_revisions`** — list revisions of a page. Mirror `wp_posts_get_revisions` but for pages endpoint:

```ts
// tests/unit/tools/pages-get-revisions.test.ts
import { describe, it, expect, vi } from 'vitest';
import { pagesGetRevisionsTool } from '../../../src/tools/pages/get-revisions.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = [{ id: 201, parent: 200, date: '', modified: '', author: 1, slug: '200-r1', title: { rendered: 'V1' }, excerpt: { rendered: '' }, content: { rendered: '<p>v1</p>' } }];

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_pages_get_revisions', () => {
  it('lists revisions', async () => {
    const client = mockClient();
    const result = await pagesGetRevisionsTool(client).handler({ page_id: 200 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { count: number; revisions: Array<{ id: number }> };
      expect(data.count).toBe(1);
      expect(data.revisions[0].id).toBe(201);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/pages/200/revisions');
  });
});
```

```ts
// src/tools/pages/get-revisions.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ page_id: z.number().int().positive() }).strict();

interface WPRevision {
  id: number; parent: number; date: string; modified: string;
  author: number; slug: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
}

export function pagesGetRevisionsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get_revisions',
    description: 'List revisions/autosaves of a page.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const revisions = await client.request<WPRevision[]>(`/wp/v2/pages/${input.page_id}/revisions`);
      return {
        page_id: input.page_id, count: revisions.length,
        revisions: revisions.map((r) => ({
          id: r.id, parent: r.parent, date: r.date, modified: r.modified,
          author_id: r.author, title: r.title?.rendered ?? '',
          excerpt: r.excerpt?.rendered ?? '', content: r.content?.rendered ?? '',
          slug: r.slug,
        })),
      };
    },
  });
}
```

- [ ] **Step 4.2: `wp_pages_get_revision`** — same as posts but for pages endpoint:

```ts
// tests/unit/tools/pages-get-revision.test.ts (similar to posts-get-revision but path is /wp/v2/pages/{id}/revisions/{rid})
import { describe, it, expect, vi } from 'vitest';
import { pagesGetRevisionTool } from '../../../src/tools/pages/get-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 201, parent: 200, date: '', modified: '', author: 1, slug: '', title: { rendered: 'V1' }, excerpt: { rendered: '' }, content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' } };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_pages_get_revision', () => {
  it('calls /wp/v2/pages/{id}/revisions/{rid}', async () => {
    const client = mockClient();
    await pagesGetRevisionTool(client).handler({ page_id: 200, revision_id: 201 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/pages/200/revisions/201');
  });
});
```

```ts
// src/tools/pages/get-revision.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  page_id: z.number().int().positive(),
  revision_id: z.number().int().positive(),
}).strict();

interface WPRevision {
  id: number; parent: number; date: string; modified: string;
  author: number; slug: string;
  title: { rendered: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string };
}

export function pagesGetRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get_revision',
    description: 'Fetch a single revision of a page by id.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const r = await client.request<WPRevision>(`/wp/v2/pages/${input.page_id}/revisions/${input.revision_id}`);
      return {
        id: r.id, parent_page_id: r.parent,
        date: r.date, modified: r.modified, author_id: r.author,
        title: r.title?.rendered ?? '',
        content: r.content?.rendered ?? '',
        excerpt: r.excerpt?.rendered ?? '',
      };
    },
  });
}
```

- [ ] **Step 4.3: `wp_pages_restore_revision`** — mirror `wp_posts_restore_revision` but for pages:

```ts
// tests/unit/tools/pages-restore-revision.test.ts (similar to posts-restore-revision)
import { describe, it, expect, vi } from 'vitest';
import { pagesRestoreRevisionTool } from '../../../src/tools/pages/restore-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const revision = { id: 201, title: { rendered: 'V1', raw: 'V1' }, excerpt: { rendered: '', raw: '' }, content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' } };
const updated = { id: 200, status: 'publish' };

function mockClient(): WPClient {
  return {
    request: vi.fn(async (path: string, opts?: { method?: string }) => {
      if (path.includes('/revisions/')) return revision;
      if (opts?.method === 'POST') return updated;
      return null;
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_pages_restore_revision', () => {
  it('updates parent page with revision content', async () => {
    const client = mockClient();
    const result = await pagesRestoreRevisionTool(client).handler({ page_id: 200, revision_id: 201 });
    expect(result.ok).toBe(true);
  });
});
```

```ts
// src/tools/pages/restore-revision.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  page_id: z.number().int().positive(),
  revision_id: z.number().int().positive(),
}).strict();

interface WPRevisionEdit {
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string };
  excerpt: { rendered: string; raw?: string };
}

interface WPPageShort { id: number; status: string; }

export function pagesRestoreRevisionTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_restore_revision',
    description: 'Restore a previous revision of a page (writes revision title/content/excerpt back to the parent page).',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const rev = await client.request<WPRevisionEdit>(`/wp/v2/pages/${input.page_id}/revisions/${input.revision_id}`);
      const body: Record<string, unknown> = {
        title: rev.title?.raw ?? rev.title?.rendered ?? '',
        content: rev.content?.raw ?? rev.content?.rendered ?? '',
        excerpt: rev.excerpt?.raw ?? rev.excerpt?.rendered ?? '',
      };
      const updated = await client.request<WPPageShort>(`/wp/v2/pages/${input.page_id}`, {
        method: 'POST', body,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_pages_restore_revision', mode: client.config.mode,
        params: { page_id: input.page_id, revision_id: input.revision_id },
        result: { ok: true, data: { page_id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { page_id: updated.id, restored_from_revision_id: input.revision_id };
    },
  });
}
```

- [ ] **Step 4.4: Update `src/tools/pages/index.ts`** to include all 3 new tools.

- [ ] **Step 4.5: Commit:**
```bash
git add src/tools/pages/get-revisions.ts src/tools/pages/get-revision.ts src/tools/pages/restore-revision.ts src/tools/pages/index.ts tests/unit/tools/pages-get-revisions.test.ts tests/unit/tools/pages-get-revision.test.ts tests/unit/tools/pages-restore-revision.test.ts
git commit -m "feat(tools/pages): get_revisions + get_revision + restore_revision"
```

---

## Task 5: Media — get + update (completeness)

**Files:** `src/tools/media/get.ts`, `src/tools/media/update.ts`, modify `src/tools/media/index.ts`, 2 test files

- [ ] **Step 5.1: `wp_media_get`** — fetch full media details. Tests (2: returns media, calls correct endpoint):

```ts
// tests/unit/tools/media-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import { mediaGetTool } from '../../../src/tools/media/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 7, date: '', modified: '', slug: 'p', status: 'inherit', type: 'attachment',
  link: '', title: { rendered: 'P' }, author: 1, alt_text: 'A',
  caption: { rendered: '' }, description: { rendered: '' },
  media_type: 'image', mime_type: 'image/jpeg', source_url: 'https://x.com/p.jpg',
  media_details: { width: 100, height: 100, filesize: 1000, sizes: {} },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_media_get', () => {
  it('returns media item', async () => {
    const client = mockClient();
    const result = await mediaGetTool(client).handler({ id: 7 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; source_url: string };
      expect(data.id).toBe(7);
      expect(data.source_url).toBe('https://x.com/p.jpg');
    }
  });

  it('calls /wp/v2/media/7', async () => {
    const client = mockClient();
    await mediaGetTool(client).handler({ id: 7 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/media/7');
  });
});
```

```ts
// src/tools/media/get.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  context: z.enum(['view', 'edit', 'embed']).default('edit'),
}).strict();

export function mediaGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_get',
    description: 'Fetch a single media item by id with all metadata: dimensions, file size, thumbnails, alt text, caption, attached post.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const media = await client.request<WPMedia>(`/wp/v2/media/${input.id}`, { query: { context: input.context } });
      return normalizeMedia(media);
    },
  });
}
```

- [ ] **Step 5.2: `wp_media_update`** — generic update of any media field (title, alt_text, caption, description, post). Tests (3: partial update, requires write-safe, rejects empty patch):

```ts
// tests/unit/tools/media-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import { mediaUpdateTool } from '../../../src/tools/media/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 7, date: '', modified: '', slug: 'p', status: 'inherit', type: 'attachment',
  link: '', title: { rendered: 'Updated' }, author: 1, alt_text: '',
  caption: { rendered: '' }, description: { rendered: '' },
  media_type: 'image', mime_type: 'image/jpeg', source_url: '',
  media_details: { sizes: {} },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(updated),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; body: Record<string, unknown> } }

describe('wp_media_update', () => {
  it('updates title only', async () => {
    const client = mockClient();
    await mediaUpdateTool(client).handler({ id: 7, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/media/7');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await mediaUpdateTool(client).handler({ id: 7, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await mediaUpdateTool(client).handler({ id: 7 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/media/update.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().optional(),
  alt_text: z.string().optional(),
  caption: z.string().optional(),
  description: z.string().optional(),
  post: z.number().int().nonnegative().optional(),
  slug: z.string().optional(),
  status: z.enum(['inherit', 'private']).optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function mediaUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_update',
    description: 'Generic partial update of media item fields: title, alt_text, caption, description, attached post, slug, status. Use wp_media_set_alt_text for the focused alt+caption+description tool when that\'s all you need.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPMedia>(`/wp/v2/media/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/media'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_media_update', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeMedia(updated);
    },
  });
}
```

- [ ] **Step 5.3: Update `src/tools/media/index.ts`** to include both.

- [ ] **Step 5.4: Commit:**
```bash
git add src/tools/media/get.ts src/tools/media/update.ts src/tools/media/index.ts tests/unit/tools/media-get.test.ts tests/unit/tools/media-update.test.ts
git commit -m "feat(tools/media): get + generic update (completeness)"
```

---

## Task 6: System — `wp_update_site_settings`

**Files:** `src/tools/system/update-site-settings.ts`, modify `src/tools/system/index.ts`, 1 test file

The endpoint is `POST /wp/v2/settings` which accepts: title, description, url, email, timezone, date_format, time_format, start_of_week, language, posts_per_page, default_category, default_post_format, default_ping_status, default_comment_status, etc.

- [ ] **Step 6.1: Tests (4: updates title, requires write-safe (publish tier — global settings are a public change), audits, rejects empty patch):**

```ts
// tests/unit/tools/system-update-site-settings.test.ts
import { describe, it, expect, vi } from 'vitest';
import { updateSiteSettingsTool } from '../../../src/tools/system/update-site-settings.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { title: 'New title', description: 'desc', url: 'https://x.com' };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(updated),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; body: Record<string, unknown> } }

describe('wp_update_site_settings', () => {
  it('updates title', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'New title' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/settings');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ title: 'New title' });
  });

  it('requires publish tier (site-wide change)', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    const calls = modeGuard.require.mock.calls.map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('audits', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_update_site_settings');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateSiteSettingsTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 6.2: Implementation:**

```ts
// src/tools/system/update-site-settings.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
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
}).strict().refine(
  (v) => Object.keys(v).length > 0,
  { message: 'at least one setting field is required' }
);

export function updateSiteSettingsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_update_site_settings',
    description: 'Update site-wide settings (title, tagline, URL, language, timezone, default category, posts_per_page, etc.). Requires manage_options capability. Treats this as a publish-tier change because it affects every visitor to the site.',
    toolset: 'system',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<Record<string, unknown>>('/wp/v2/settings', {
        method: 'POST', body: input,
        cacheInvalidatePrefixes: ['/wp/v2/settings'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_update_site_settings', mode: client.config.mode,
        params: { fields: Object.keys(input) },
        result: { ok: true, data: { fields_returned: Object.keys(updated).length } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { updated_fields: Object.keys(input), settings: updated };
    },
  });
}
```

- [ ] **Step 6.3: Update `src/tools/system/index.ts`** to include `updateSiteSettingsTool(client)`.

- [ ] **Step 6.4: Commit:**
```bash
git add src/tools/system/update-site-settings.ts src/tools/system/index.ts tests/unit/tools/system-update-site-settings.test.ts
git commit -m "feat(tools/system): wp_update_site_settings (publish-tier write)"
```

---

## Task 7: Batch API — `wp_batch`

**Files:** `src/tools/batch/batch.ts`, `src/tools/batch/index.ts`, modify `src/tools/index.ts`, 1 test file

WP REST batch endpoint is `POST /wp/v2/batch/v1`. Body:

```json
{
  "validation": "require-all-validate",
  "requests": [
    { "method": "POST", "path": "/wp/v2/posts/1", "body": { ... } }
  ]
}
```

Max 25 requests per batch. Validation modes: `require-all-validate` (default) or `normal`.

- [ ] **Step 7.1: Tests (4: sends requests, requires write-safe, audits, rejects more than 25 requests):**

```ts
// tests/unit/tools/batch.test.ts
import { describe, it, expect, vi } from 'vitest';
import { batchTool } from '../../../src/tools/batch/batch.js';
import type { WPClient } from '../../../src/wp-client.js';

const batchResponse = {
  responses: [
    { status: 200, body: { id: 1 } },
    { status: 200, body: { id: 2 } },
  ],
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(batchResponse),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { method: string; body: { requests: unknown[]; validation: string } } }

describe('wp_batch', () => {
  it('sends batched requests', async () => {
    const client = mockClient();
    const result = await batchTool(client).handler({
      requests: [
        { method: 'POST', path: '/wp/v2/posts/1', body: { title: 'A' } },
        { method: 'POST', path: '/wp/v2/posts/2', body: { title: 'B' } },
      ],
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/batch/v1');
    expect(call[1].method).toBe('POST');
    expect(call[1].body.requests.length).toBe(2);
    expect(call[1].body.validation).toBe('require-all-validate');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await batchTool(client).handler({ requests: [{ method: 'POST', path: '/wp/v2/posts/1', body: {} }] });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await batchTool(client).handler({ requests: [{ method: 'POST', path: '/wp/v2/posts/1', body: {} }] });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_batch');
  });

  it('rejects more than 25 requests', async () => {
    const client = mockClient();
    const requests = Array.from({ length: 26 }, (_, i) => ({
      method: 'POST' as const, path: `/wp/v2/posts/${i + 1}`, body: {} as Record<string, unknown>,
    }));
    const result = await batchTool(client).handler({ requests });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 7.2: Implementation:**

```ts
// src/tools/batch/batch.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const requestSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string().min(1).startsWith('/'),
  body: z.record(z.unknown()).optional(),
  headers: z.record(z.string()).optional(),
}).strict();

const inputSchema = z.object({
  requests: z.array(requestSchema).min(1).max(25),
  validation: z.enum(['require-all-validate', 'normal']).default('require-all-validate'),
}).strict();

interface BatchResponse {
  responses: Array<{ status: number; body?: Record<string, unknown>; headers?: Record<string, string> }>;
  failed?: string[];
}

export function batchTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_batch',
    description: 'Execute up to 25 WP REST requests in a single round-trip via /wp/v2/batch/v1. Use for performance when applying many independent writes. validation="require-all-validate" (default) rejects the batch if any request fails validation; "normal" runs everything best-effort.',
    toolset: 'batch',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const response = await client.request<BatchResponse>('/wp/v2/batch/v1', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/'],
      });
      const succeeded = response.responses.filter((r) => r.status >= 200 && r.status < 300).length;
      const failed = response.responses.length - succeeded;
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_batch', mode: client.config.mode,
        params: { count: input.requests.length, validation: input.validation, paths: input.requests.map((r) => r.path) },
        result: { ok: true, data: { succeeded, failed } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return {
        count: input.requests.length, succeeded, failed,
        responses: response.responses.map((r, i) => ({
          index: i, status: r.status, path: input.requests[i]?.path,
          body: r.body ?? null,
        })),
      };
    },
  });
}
```

- [ ] **Step 7.3: Factory `src/tools/batch/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { batchTool } from './batch.js';

export function getBatchTools(client: WPClient): ToolDefinition[] {
  return [batchTool(client)];
}
```

- [ ] **Step 7.4: Register in `src/tools/index.ts`** — `if (allowed.has('batch')) tools.push(...getBatchTools(client));`

- [ ] **Step 7.5: Commit:**
```bash
git add src/tools/batch/ tests/unit/tools/batch.test.ts src/tools/index.ts
git commit -m "feat(tools/batch): wp_batch executes up to 25 REST requests in one round-trip"
```

---

## Task 8: Full QA gate + README + tag `v1.2.0-rc1`

- [ ] **Step 8.1: All gates:**

```bash
npm run lint && npm run type-check && npm test && npm run build && npm run format:check
```

All clean. Expected: previous ~337 + ~36 new (3+2+4+3+3 blocks=15, 2+3 posts-rev=5, 1+1+1 pages-rev=3, 2+3 media=5, 4 settings, 4 batch = 36) = **~373 tests**. Accept 370-378.

- [ ] **Step 8.2: Smoke test (Node 22):**

```bash
WP_URL=https://example.com WP_USER=admin WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); print('count:', len([t for t in d['result']['tools']]))"
```

Expected: **72 tools** (59 from Plan 11 + 13).

- [ ] **Step 8.3: Update README — add new sections:**

```markdown
### Reusable Blocks (5)
- `wp_blocks_list` / `_get` / `_create` / `_update` / `_delete` — Gutenberg reusable block CRUD

### Revisions detail + restore (4 — extending posts and pages)
- `wp_posts_get_revision` — fetch one revision
- `wp_posts_restore_revision` — rollback a post to an earlier state
- `wp_pages_get_revisions` — list revisions of a page
- `wp_pages_get_revision` / `_restore_revision` — same for pages

### Media completeness (2)
- `wp_media_get` — full media metadata
- `wp_media_update` — generic partial update of any media field

### System (1 new)
- `wp_update_site_settings` — write title, tagline, timezone, language, posts_per_page, etc.

### Batch (1)
- `wp_batch` — execute up to 25 REST requests in one round-trip
```

- [ ] **Step 8.4: Commit + tag:**

```bash
git add README.md
git commit -m "docs: v1.2 with reusable blocks, revisions detail/restore, batch, media completeness"

git tag -a v1.2.0-rc1 -m "v1.2 release candidate: 13 new tools (blocks + revisions detail + media completeness + settings update + batch). 72 total."
git tag --list
```

---

## Done with Plan 12

At this point you have:
- **72 tools total** (was 59)
- ~373 unit tests passing
- Tag `v1.2.0-rc1`
- Reusable blocks toolset, batch API, revisions rollback workflows
