# mcp-wordpress — Plan 2: Posts CRUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Complete the posts toolset by adding 7 more tools on top of `wp_posts_list` (already shipped in Plan 1): `wp_posts_get`, `wp_posts_create`, `wp_posts_update`, `wp_posts_publish`, `wp_posts_schedule`, `wp_posts_delete`, `wp_posts_get_revisions`. After this plan, posts are fully manageable (CRUD + scheduling + revisions) from the MCP.

**Architecture:** Each tool is a thin layer: Zod schema → REST call via WPClient → normalized response. Reuses everything from Plan 1 (WPClient, ModeGuard, ResponseCache, audit log, error mapping, tool framework). Writes invalidate the posts list cache. Writes also append to the audit log. Each destructive op respects the mode tier system.

**Tech Stack:** Same as Plan 1. No new dependencies.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 6 (posts category).

**Plan 1 references:**
- `WPClient.request<T>(path, { method, query, body, cache, cacheInvalidatePrefixes })` — see `src/wp-client.ts`
- `defineTool(client, options)` factory — see `src/tools/tool.ts`
- `ModeGuard.require(tier)` — see `src/utils/mode-guard.ts`
- `AuditLog.write(entry)` — see `src/utils/audit.ts`
- Existing `wp_posts_list` — see `src/tools/posts/list.ts` (use as the canonical pattern)

**Out of scope:**
- Block builder helpers (Plan 5+)
- ACF custom field handling (Plan 5+)
- Page builder support (Elementor/Divi) — already documented as unsupported

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/tools/posts/
│   ├── index.ts                      # MODIFIED — add 7 new tools to factory
│   ├── list.ts                       # unchanged
│   ├── get.ts                        # NEW
│   ├── create.ts                     # NEW
│   ├── update.ts                     # NEW
│   ├── publish.ts                    # NEW
│   ├── schedule.ts                   # NEW
│   ├── delete.ts                     # NEW
│   ├── revisions.ts                  # NEW
│   └── helpers/
│       └── normalize.ts              # NEW — extract normalize(post) shared by list/get
└── tests/unit/tools/
    ├── posts-get.test.ts             # NEW
    ├── posts-create.test.ts          # NEW
    ├── posts-update.test.ts          # NEW
    ├── posts-publish.test.ts         # NEW
    ├── posts-schedule.test.ts        # NEW
    ├── posts-delete.test.ts          # NEW
    └── posts-revisions.test.ts       # NEW
```

---

## Task 1: Extract shared `normalize(post)` helper

**Files:**
- Create: `src/tools/posts/helpers/normalize.ts`
- Modify: `src/tools/posts/list.ts`

**Rationale:** `wp_posts_list` already has an internal `normalize()` function. Both `list` and `get` need the same shape. Extract to a helper before adding `get`.

- [ ] **Step 1.1: Create the shared helper**

```ts
// src/tools/posts/helpers/normalize.ts

export interface WPPost {
  id: number;
  date: string;
  date_gmt?: string;
  modified: string;
  modified_gmt?: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string; raw?: string };
  content?: { rendered: string; raw?: string; protected: boolean };
  excerpt?: { rendered: string; raw?: string; protected: boolean };
  author: number;
  featured_media: number;
  categories?: number[];
  tags?: number[];
  meta?: Record<string, unknown>;
  sticky?: boolean;
  format?: string;
  template?: string;
}

export interface NormalizedPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  link: string;
  title: string;
  excerpt: string;
  content: string | null;
  author_id: number;
  category_ids: number[];
  tag_ids: number[];
  featured_media_id: number | null;
  sticky: boolean;
  format: string;
}

export function normalizePost(post: WPPost, opts: { includeContent?: boolean } = {}): NormalizedPost {
  return {
    id: post.id,
    date: post.date,
    modified: post.modified,
    slug: post.slug,
    status: post.status,
    link: post.link,
    title: post.title?.rendered ?? '',
    excerpt: post.excerpt?.rendered ?? '',
    content: opts.includeContent ? (post.content?.rendered ?? '') : null,
    author_id: post.author,
    category_ids: post.categories ?? [],
    tag_ids: post.tags ?? [],
    featured_media_id: post.featured_media || null,
    sticky: post.sticky ?? false,
    format: post.format ?? 'standard',
  };
}
```

- [ ] **Step 1.2: Refactor `src/tools/posts/list.ts`** to use the shared helper. Replace its inline `interface WPPost`, `interface NormalizedPost`, and `function normalize(...)` with an import from `./helpers/normalize.js`. The `list` tool calls `normalizePost(p)` (no content).

Full replacement of the affected block:

```ts
import { normalizePost, type WPPost } from './helpers/normalize.js';
```

(remove the original `interface WPPost`, `interface NormalizedPost`, and `function normalize()`)

In the `run` function, change:
```ts
posts: posts.map(normalize),
```
to:
```ts
posts: posts.map((p) => normalizePost(p)),
```

- [ ] **Step 1.3: Run tests, expect green**

Run:
```bash
npx vitest run tests/unit/tools/posts-list.test.ts
```

Expected: 4 tests still pass (the public output shape is unchanged).

- [ ] **Step 1.4: Run full type-check and full suite**

```bash
npx tsc --noEmit
npx vitest run
```

Both clean. 43 tests passing.

- [ ] **Step 1.5: Commit**

```bash
git add src/tools/posts/helpers/normalize.ts src/tools/posts/list.ts
git commit -m "refactor(posts): extract shared normalizePost helper"
```

---

## Task 2: `wp_posts_get`

**Files:**
- Create: `src/tools/posts/get.ts`, `tests/unit/tools/posts-get.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/tools/posts-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsGetTool } from '../../../src/tools/posts/get.js';

const sample = {
  id: 42,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'hello',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=42',
  title: { rendered: 'Hello', raw: 'Hello' },
  content: { rendered: '<p>Body</p>', raw: '<p>Body</p>', protected: false },
  excerpt: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [1],
  tags: [],
};

function mockClient(result: unknown, throws?: unknown): WPClient {
  return {
    request: throws
      ? vi.fn().mockRejectedValue(throws)
      : vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get', () => {
  it('returns normalized post with content', async () => {
    const client = mockClient(sample);
    const result = await postsGetTool(client).handler({ id: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; title: string; content: string };
      expect(data.id).toBe(42);
      expect(data.title).toBe('Hello');
      expect(data.content).toContain('<p>Body</p>');
    }
  });

  it('calls REST with context=edit by default (for raw fields)', async () => {
    const client = mockClient(sample);
    await postsGetTool(client).handler({ id: 42 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/42');
    expect(req.mock.calls[0][1].query).toMatchObject({ context: 'edit' });
  });

  it('supports context=view explicitly', async () => {
    const client = mockClient(sample);
    await postsGetTool(client).handler({ id: 42, context: 'view' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][1].query).toMatchObject({ context: 'view' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(sample);
    const result = await postsGetTool(client).handler({ id: 'forty-two' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('returns not_found error when WP REST returns 404', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no such post', {}, 404));
    const result = await postsGetTool(client).handler({ id: 999 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('not_found');
  });
});
```

- [ ] **Step 2.2: Run, see fail**

```bash
npx vitest run tests/unit/tools/posts-get.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 2.3: Implement `src/tools/posts/get.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function postsGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_get',
    description:
      'Fetch a single blog post by ID. Returns the normalized post with full content (rendered HTML). Use context=edit (default) to include raw fields when available; context=view for the public-facing rendered version only.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const post = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        query: { context: input.context },
      });
      return normalizePost(post, { includeContent: true });
    },
  });
}
```

- [ ] **Step 2.4: Run tests, see green**

```bash
npx vitest run tests/unit/tools/posts-get.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/tools/posts/get.ts tests/unit/tools/posts-get.test.ts
git commit -m "feat(tools/posts): wp_posts_get with context option and content rendering"
```

---

## Task 3: `wp_posts_create`

**Files:**
- Create: `src/tools/posts/create.ts`, `tests/unit/tools/posts-create.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/tools/posts-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsCreateTool } from '../../../src/tools/posts/create.js';

const createdSample = {
  id: 100,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'new-post',
  status: 'draft',
  type: 'post',
  link: 'https://example.com/?p=100',
  title: { rendered: 'New Post' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
  } as unknown as WPClient;
}

describe('wp_posts_create', () => {
  it('creates a draft by default', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({
      title: 'New Post',
      content: '<p>Hi</p>',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts');
    expect(req.mock.calls[0][1].method).toBe('POST');
    expect(req.mock.calls[0][1].body).toMatchObject({ status: 'draft', title: 'New Post' });
  });

  it('requires write-safe mode', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status=publish', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y', status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    const calls = modeGuard.require.mock.calls.map((c) => c[0]);
    expect(calls).toContain('write-safe');
    expect(calls).toContain('publish');
  });

  it('invalidates the posts list cache', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][1].cacheInvalidatePrefixes).toContain('/wp/v2/posts');
  });

  it('appends to audit log', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'New Post', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write).toHaveBeenCalled();
    const entry = audit.write.mock.calls[0][0];
    expect(entry.tool).toBe('wp_posts_create');
    expect(entry.result.ok).toBe(true);
  });

  it('rejects empty title', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects empty content', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({ title: 'X', content: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('passes through categories and tags', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({
      title: 'X',
      content: 'Y',
      categories: [1, 2],
      tags: [3],
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][1].body).toMatchObject({ categories: [1, 2], tags: [3] });
  });
});
```

- [ ] **Step 3.2: Run, see fail**

```bash
npx vitest run tests/unit/tools/posts-create.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3.3: Implement `src/tools/posts/create.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    title: z.string().min(1, 'title cannot be empty').max(300),
    content: z.string().min(1, 'content cannot be empty'),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).default('draft'),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    sticky: z.boolean().optional(),
    format: z
      .enum(['standard', 'aside', 'chat', 'gallery', 'link', 'image', 'quote', 'status', 'video', 'audio'])
      .optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();

export function postsCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_create',
    description:
      'Create a new blog post. Default status is "draft" (safe). Use status="publish" to publish immediately (requires publish tier), or status="future" with `date` to schedule.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const startedAt = Date.now();
      const created = await client.request<WPPost>('/wp/v2/posts', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_create',
        mode: client.config.mode,
        params: { title: input.title, status: input.status },
        result: { ok: true, data: { id: created.id, status: created.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(created, { includeContent: true });
    },
  });
}
```

- [ ] **Step 3.4: Run tests, see green**

```bash
npx vitest run tests/unit/tools/posts-create.test.ts
```

Expected: 8 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/tools/posts/create.ts tests/unit/tools/posts-create.test.ts
git commit -m "feat(tools/posts): wp_posts_create with mode tier enforcement and audit log"
```

---

## Task 4: `wp_posts_update`

**Files:**
- Create: `src/tools/posts/update.ts`, `tests/unit/tools/posts-update.test.ts`

- [ ] **Step 4.1: Write the failing test**

```ts
// tests/unit/tools/posts-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsUpdateTool } from '../../../src/tools/posts/update.js';

const updatedSample = {
  id: 50,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'updated',
  status: 'draft',
  type: 'post',
  link: 'https://example.com/?p=50',
  title: { rendered: 'Updated Title' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Updated</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_update', () => {
  it('partial update: only title', async () => {
    const client = mockClient(updatedSample);
    const result = await postsUpdateTool(client).handler({ id: 50, title: 'Updated Title' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/50');
    expect(req.mock.calls[0][1].method).toBe('POST');
    expect(req.mock.calls[0][1].body).toEqual({ title: 'Updated Title' });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('also requires publish tier when status changes to publish', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    const calls = modeGuard.require.mock.calls.map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('invalidates the post and posts list cache', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const prefixes = req.mock.calls[0][1].cacheInvalidatePrefixes as string[];
    expect(prefixes).toContain('/wp/v2/posts');
  });

  it('audits the update', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write).toHaveBeenCalled();
    expect(audit.write.mock.calls[0][0].tool).toBe('wp_posts_update');
  });

  it('rejects when no updatable field is provided', async () => {
    const client = mockClient(updatedSample);
    const result = await postsUpdateTool(client).handler({ id: 50 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 4.2: Run, see fail**

```bash
npx vitest run tests/unit/tools/posts-update.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 4.3: Implement `src/tools/posts/update.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1).max(300).optional(),
    content: z.string().min(1).optional(),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).optional(),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    sticky: z.boolean().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict()
  .refine(
    (v) => {
      const { id: _id, ...rest } = v;
      return Object.keys(rest).length > 0;
    },
    { message: 'at least one updatable field is required besides id' }
  );

export function postsUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_update',
    description:
      'Partially update an existing post by id. Only fields provided are changed. Status transitions to publish/future/private require the publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: true });
    },
  });
}
```

- [ ] **Step 4.4: Run tests, see green**

```bash
npx vitest run tests/unit/tools/posts-update.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 4.5: Commit**

```bash
git add src/tools/posts/update.ts tests/unit/tools/posts-update.test.ts
git commit -m "feat(tools/posts): wp_posts_update partial update with status-tier enforcement"
```

---

## Task 5: `wp_posts_publish` (shortcut to set status=publish)

**Files:**
- Create: `src/tools/posts/publish.ts`, `tests/unit/tools/posts-publish.test.ts`

- [ ] **Step 5.1: Write the failing test**

```ts
// tests/unit/tools/posts-publish.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsPublishTool } from '../../../src/tools/posts/publish.js';

const publishedSample = {
  id: 75,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'now-live',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=75',
  title: { rendered: 'Now Live' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_publish', () => {
  it('sets status to publish via POST', async () => {
    const client = mockClient(publishedSample);
    const result = await postsPublishTool(client).handler({ id: 75 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/75');
    expect(req.mock.calls[0][1].method).toBe('POST');
    expect(req.mock.calls[0][1].body).toEqual({ status: 'publish' });
  });

  it('requires publish tier', async () => {
    const client = mockClient(publishedSample);
    await postsPublishTool(client).handler({ id: 75 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('publish');
  });

  it('audits the publish event', async () => {
    const client = mockClient(publishedSample);
    await postsPublishTool(client).handler({ id: 75 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write.mock.calls[0][0].tool).toBe('wp_posts_publish');
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(publishedSample);
    const result = await postsPublishTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
  });
});
```

- [ ] **Step 5.2: Run, see fail**

- [ ] **Step 5.3: Implement `src/tools/posts/publish.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function postsPublishTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_publish',
    description:
      'Publish an existing post by id (sets status to "publish"). Shortcut for wp_posts_update with status="publish". Requires publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        method: 'POST',
        body: { status: 'publish' },
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_publish',
        mode: client.config.mode,
        params: { id: input.id },
        result: { ok: true, data: { id: updated.id, status: updated.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: false });
    },
  });
}
```

- [ ] **Step 5.4: Run tests, see green**

Expected: 4 tests pass.

- [ ] **Step 5.5: Commit**

```bash
git add src/tools/posts/publish.ts tests/unit/tools/posts-publish.test.ts
git commit -m "feat(tools/posts): wp_posts_publish shortcut for status=publish"
```

---

## Task 6: `wp_posts_schedule`

**Files:**
- Create: `src/tools/posts/schedule.ts`, `tests/unit/tools/posts-schedule.test.ts`

- [ ] **Step 6.1: Write the failing test**

```ts
// tests/unit/tools/posts-schedule.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsScheduleTool } from '../../../src/tools/posts/schedule.js';

const scheduledSample = {
  id: 80,
  date: '2026-12-25T09:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'xmas',
  status: 'future',
  type: 'post',
  link: 'https://example.com/?p=80',
  title: { rendered: 'Holiday Post' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Ho ho ho</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_schedule', () => {
  it('sets status=future with provided date', async () => {
    const client = mockClient(scheduledSample);
    const result = await postsScheduleTool(client).handler({
      id: 80,
      date: '2026-12-25T09:00:00Z',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][1].body).toMatchObject({ status: 'future', date: '2026-12-25T09:00:00Z' });
  });

  it('rejects date in the past', async () => {
    const client = mockClient(scheduledSample);
    const result = await postsScheduleTool(client).handler({ id: 80, date: '2020-01-01T00:00:00Z' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires publish tier', async () => {
    const client = mockClient(scheduledSample);
    await postsScheduleTool(client).handler({ id: 80, date: '2030-01-01T00:00:00Z' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('publish');
  });
});
```

- [ ] **Step 6.2: Run, see fail**

- [ ] **Step 6.3: Implement `src/tools/posts/schedule.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    date: z.string().datetime({ offset: true }),
  })
  .strict()
  .refine((v) => new Date(v.date).getTime() > Date.now(), {
    message: 'date must be in the future',
    path: ['date'],
  });

export function postsScheduleTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_schedule',
    description:
      'Schedule a post for future publication by setting status="future" and date. The date must be in the future. Requires publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        method: 'POST',
        body: { status: 'future', date: input.date },
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_schedule',
        mode: client.config.mode,
        params: { id: input.id, date: input.date },
        result: { ok: true, data: { id: updated.id, status: updated.status, date: updated.date } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: false });
    },
  });
}
```

- [ ] **Step 6.4: Run tests, see green**

Expected: 3 tests pass.

- [ ] **Step 6.5: Commit**

```bash
git add src/tools/posts/schedule.ts tests/unit/tools/posts-schedule.test.ts
git commit -m "feat(tools/posts): wp_posts_schedule with future date validation"
```

---

## Task 7: `wp_posts_delete`

**Files:**
- Create: `src/tools/posts/delete.ts`, `tests/unit/tools/posts-delete.test.ts`

- [ ] **Step 7.1: Write the failing test**

```ts
// tests/unit/tools/posts-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsDeleteTool } from '../../../src/tools/posts/delete.js';

function mockClient(result: unknown = { deleted: false, id: 99 }): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_delete', () => {
  it('soft delete (to trash) by default', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/99');
    expect(req.mock.calls[0][1].method).toBe('DELETE');
    expect(req.mock.calls[0][1].query).toMatchObject({ force: false });
  });

  it('requires delete-trash tier by default', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({ id: 99 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('delete-trash');
  });

  it('force=true requires hard-delete tier and confirm token', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({ id: 99, force: true, confirm: 'DELETE_PERMANENTLY_99' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][1].query).toMatchObject({ force: true });
  });

  it('force=true without correct confirm token errors confirm_required', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99, force: true, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('force=true without confirm at all errors confirm_required', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99, force: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits the delete', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({ id: 99 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write.mock.calls[0][0].tool).toBe('wp_posts_delete');
  });
});
```

- [ ] **Step 7.2: Run, see fail**

- [ ] **Step 7.3: Implement `src/tools/posts/delete.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    force: z.boolean().default(false),
    confirm: z.string().optional(),
  })
  .strict();

export function postsDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_delete',
    description:
      'Delete a post. Default sends it to the trash (recoverable). Pass force=true with confirm="DELETE_PERMANENTLY_<id>" to permanently delete (requires MODE=full).',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      if (input.force) {
        const expected = `DELETE_PERMANENTLY_${input.id}`;
        if (input.confirm !== expected) {
          throw new WPError(
            'confirm_required',
            `Hard delete requires confirm="${expected}" exactly. Got: ${input.confirm ?? '(missing)'}`,
            { expected_confirm: expected }
          );
        }
        client.modeGuard.require('hard-delete');
      } else {
        client.modeGuard.require('delete-trash');
      }
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/posts/${input.id}`, {
        method: 'DELETE',
        query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_delete',
        mode: client.config.mode,
        params: { id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: input.id, force: input.force, deleted: true };
    },
  });
}
```

- [ ] **Step 7.4: Run tests, see green**

Expected: 6 tests pass.

- [ ] **Step 7.5: Commit**

```bash
git add src/tools/posts/delete.ts tests/unit/tools/posts-delete.test.ts
git commit -m "feat(tools/posts): wp_posts_delete with trash default and force+confirm for hard delete"
```

---

## Task 8: `wp_posts_get_revisions`

**Files:**
- Create: `src/tools/posts/revisions.ts`, `tests/unit/tools/posts-revisions.test.ts`

- [ ] **Step 8.1: Write the failing test**

```ts
// tests/unit/tools/posts-revisions.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsRevisionsTool } from '../../../src/tools/posts/revisions.js';

const revisionsSample = [
  {
    id: 101,
    parent: 100,
    date: '2026-06-01T11:30:00',
    modified: '2026-06-01T11:30:00',
    author: 1,
    title: { rendered: 'Updated Title' },
    excerpt: { rendered: '' },
    content: { rendered: '<p>v2</p>', protected: false },
    slug: '100-revision-v1',
  },
  {
    id: 102,
    parent: 100,
    date: '2026-06-01T11:45:00',
    modified: '2026-06-01T11:45:00',
    author: 1,
    title: { rendered: 'Updated Title v2' },
    excerpt: { rendered: '' },
    content: { rendered: '<p>v3</p>', protected: false },
    slug: '100-revision-v2',
  },
];

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get_revisions', () => {
  it('returns list of revisions for a post', async () => {
    const client = mockClient(revisionsSample);
    const result = await postsRevisionsTool(client).handler({ post_id: 100 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { count: number; revisions: Array<{ id: number }> };
      expect(data.count).toBe(2);
      expect(data.revisions[0].id).toBe(101);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/100/revisions');
  });

  it('requires read tier only', async () => {
    const client = mockClient(revisionsSample);
    await postsRevisionsTool(client).handler({ post_id: 100 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 8.2: Run, see fail**

- [ ] **Step 8.3: Implement `src/tools/posts/revisions.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ post_id: z.number().int().positive() }).strict();

interface WPRevision {
  id: number;
  parent: number;
  date: string;
  modified: string;
  author: number;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
  slug: string;
}

export function postsRevisionsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_get_revisions',
    description:
      'List revisions of a post (autosaves + manual revisions). Returns each revision with id, parent post id, author, dates, and rendered title/content/excerpt. Read-only.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const revisions = await client.request<WPRevision[]>(
        `/wp/v2/posts/${input.post_id}/revisions`
      );
      return {
        post_id: input.post_id,
        count: revisions.length,
        revisions: revisions.map((r) => ({
          id: r.id,
          parent: r.parent,
          date: r.date,
          modified: r.modified,
          author_id: r.author,
          title: r.title?.rendered ?? '',
          excerpt: r.excerpt?.rendered ?? '',
          content: r.content?.rendered ?? '',
          slug: r.slug,
        })),
      };
    },
  });
}
```

- [ ] **Step 8.4: Run tests, see green**

Expected: 2 tests pass.

- [ ] **Step 8.5: Commit**

```bash
git add src/tools/posts/revisions.ts tests/unit/tools/posts-revisions.test.ts
git commit -m "feat(tools/posts): wp_posts_get_revisions list post revision history"
```

---

## Task 9: Register all new tools

**Files:**
- Modify: `src/tools/posts/index.ts`

- [ ] **Step 9.1: Replace the contents**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { postsListTool } from './list.js';
import { postsGetTool } from './get.js';
import { postsCreateTool } from './create.js';
import { postsUpdateTool } from './update.js';
import { postsPublishTool } from './publish.js';
import { postsScheduleTool } from './schedule.js';
import { postsDeleteTool } from './delete.js';
import { postsRevisionsTool } from './revisions.js';

export function getPostsTools(client: WPClient): ToolDefinition[] {
  return [
    postsListTool(client),
    postsGetTool(client),
    postsCreateTool(client),
    postsUpdateTool(client),
    postsPublishTool(client),
    postsScheduleTool(client),
    postsDeleteTool(client),
    postsRevisionsTool(client),
  ];
}
```

- [ ] **Step 9.2: Verify all type-checks, lint, tests pass**

```bash
npx tsc --noEmit
npx vitest run
npm run lint
```

Expected: type-check clean, all tests pass (43 from Plan 1 + 5 + 8 + 6 + 4 + 3 + 6 + 2 = 77 total), lint clean.

- [ ] **Step 9.3: Smoke test that the MCP server lists the new tools**

```bash
npm run build
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); print(sorted([t['name'] for t in d['result']['tools']]))"
```

Expected output:
```
['wp_health_check', 'wp_posts_create', 'wp_posts_delete', 'wp_posts_get', 'wp_posts_get_revisions', 'wp_posts_list', 'wp_posts_publish', 'wp_posts_schedule', 'wp_posts_update']
```

(Note: this step needs Node ≥22 for native fetch in WPClient — if running on Node 20, the SERVER will start but health_check requests against the URL would fail at runtime. The `tools/list` JSON-RPC method does NOT execute any tool — it only enumerates them, which does not require fetch. So this step works on Node 20.)

If Node 20 fails this step for any environmental reason, skip and verify via the test suite only.

- [ ] **Step 9.4: Commit**

```bash
git add src/tools/posts/index.ts
git commit -m "feat(tools/posts): register 7 new posts tools in the toolset factory"
```

---

## Task 10: Update README and tag v0.2.0-posts

**Files:**
- Modify: `README.md`

- [ ] **Step 10.1: Update README's "What works today" section**

Find this block in `README.md`:

```markdown
## v0.1 — what works today

- `wp_health_check` — verify connectivity, detect REST namespaces, detect MCP Bridge and SEO plugins
- `wp_posts_list` — list posts with filters (status, search, author, categories, tags, date range, ordering, pagination)
```

Replace with:

```markdown
## v0.2 — what works today

### System
- `wp_health_check` — verify connectivity, detect REST namespaces, detect MCP Bridge and SEO plugins

### Posts (full CRUD)
- `wp_posts_list` — list with filters (status, search, author, categories, tags, date range, ordering, pagination)
- `wp_posts_get` — fetch a single post by id with full content
- `wp_posts_create` — create a draft (default) or any status (publish/future/private require publish tier)
- `wp_posts_update` — partial update by id
- `wp_posts_publish` — shortcut to set status=publish
- `wp_posts_schedule` — schedule for future publication (date must be in the future)
- `wp_posts_delete` — to trash by default; force+confirm for hard delete (MODE=full)
- `wp_posts_get_revisions` — list revisions/autosaves of a post
```

- [ ] **Step 10.2: Run final QA gate**

```bash
npm run lint
npm run type-check
npm test
npm run build
```

All clean.

- [ ] **Step 10.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: update README with v0.2 posts CRUD tools"

git tag -a v0.2.0-posts -m "Posts milestone: full CRUD + scheduling + revisions (8 tools)"
git tag --list
```

---

## Done with Plan 2

At this point you have:
- 9 tools in the posts category (1 from Plan 1 + 7 new + the existing list)
- 77 unit tests passing
- Tag `v0.2.0-posts`
- Posts are fully manageable from the MCP

## Roadmap of follow-up plans

- **Plan 3** — pages CRUD (5 tools), media (4 tools), taxonomies (5 tools), search (1 tool)
- **Plan 4** — Companion PHP plugin
- **Plan 5** — SEO Provider abstraction + `wp_seo_*` tools
- **Plan 6** — Analyzers + SEO analysis tools
- **Plan 7** — Bulk operations
- **Plan 8** — System tools (`wp_get_site_info`, `wp_detect_page_builder`) + CI/CD + v1.0 release
