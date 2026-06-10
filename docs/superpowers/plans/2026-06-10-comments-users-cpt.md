# mcp-wordpress — Plan 11: Comments + Users + Discovery + CPT + Taxonomies Completeness

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 26 tools across 5 high-value categories that fill the biggest gaps in our coverage of the WordPress REST API: comments moderation (5), users management (6), site discovery (4 — post types/taxonomies/statuses), generic CPT CRUD (5), and taxonomy completeness (6 — get/update/delete for categories+tags).

**Architecture:** Same patterns as prior plans. Three new toolsets (`comments`, `users`, `discovery`) plus a generic `cpt` toolset that operates on any post type discovered via `/wp/v2/types`. Existing `taxonomies` toolset extended with missing CRUD. Reuses `defineTool`, `WPClient`, `ModeGuard`, `AuditLog`, `WPError`, `normalizeTerm` helpers.

**Tech Stack:** Same as prior plans. No new dependencies.

**Spec reference:** based on the API gap analysis in this conversation.

**Out of scope:**
- Reusable blocks (Plan 12)
- Revisions detail / restore (Plan 12)
- Batch API (Plan 12)
- Settings UPDATE (Plan 12)
- Themes, plugins management, menus, FSE (Plan 13+)

---

## File structure created/modified

```
mcp-wordpress/
├── src/tools/
│   ├── comments/
│   │   ├── index.ts                         # NEW
│   │   ├── helpers/normalize.ts             # NEW
│   │   ├── list.ts, get.ts, create.ts, update.ts, delete.ts  # NEW (5)
│   ├── users/
│   │   ├── index.ts                         # NEW
│   │   ├── helpers/normalize.ts             # NEW
│   │   ├── list.ts, get.ts, get-current.ts, create.ts, update.ts, delete.ts  # NEW (6)
│   ├── discovery/
│   │   ├── index.ts                         # NEW
│   │   ├── post-types.ts, taxonomies.ts, statuses.ts, site-capabilities.ts  # NEW (4)
│   ├── cpt/
│   │   ├── index.ts                         # NEW
│   │   ├── list.ts, get.ts, create.ts, update.ts, delete.ts  # NEW (5)
│   ├── taxonomies/
│   │   ├── index.ts                         # MODIFIED — register 6 new
│   │   ├── get-category.ts, update-category.ts, delete-category.ts  # NEW
│   │   └── get-tag.ts, update-tag.ts, delete-tag.ts                  # NEW
│   └── index.ts                             # MODIFIED — register 4 new toolsets
├── src/config.ts                            # MODIFIED — add 'comments','users','discovery','cpt' to VALID_TOOLSETS
└── tests/unit/                              # 24 new test files
```

---

## Task 1: Extend config with new toolset names

**Files:**
- Modify: `src/config.ts`
- Modify: `src/types.ts`

- [ ] **Step 1.1: Update `VALID_TOOLSETS` in `src/config.ts`**

Find:
```ts
const VALID_TOOLSETS = ['posts', 'pages', 'media', 'taxonomies', 'search', 'seo', 'bulk', 'system'] as const;
```

Replace with:
```ts
const VALID_TOOLSETS = [
  'posts', 'pages', 'media', 'taxonomies', 'search', 'seo', 'bulk', 'system',
  'comments', 'users', 'discovery', 'cpt',
] as const;
```

- [ ] **Step 1.2: Update `Toolset` type in `src/types.ts`**

Find:
```ts
export type Toolset = 'posts' | 'pages' | 'media' | 'taxonomies' | 'search' | 'seo' | 'bulk' | 'system';
```

Replace with:
```ts
export type Toolset =
  | 'posts' | 'pages' | 'media' | 'taxonomies' | 'search' | 'seo' | 'bulk' | 'system'
  | 'comments' | 'users' | 'discovery' | 'cpt';
```

- [ ] **Step 1.3: Verify config tests still pass**

```bash
npx vitest run tests/unit/config.test.ts
```

Expected: 8 tests pass (default config still gets all toolsets enabled).

- [ ] **Step 1.4: Commit**

```bash
git add src/config.ts src/types.ts
git commit -m "feat(config): register comments/users/discovery/cpt toolset names"
```

---

## Task 2: Comments — `normalizeComment` helper + `wp_comments_list`

**Files:**
- Create: `src/tools/comments/helpers/normalize.ts`
- Create: `src/tools/comments/list.ts`
- Create: `tests/unit/tools/comments-list.test.ts`

- [ ] **Step 2.1: Create the normalize helper**

```ts
// src/tools/comments/helpers/normalize.ts
export interface WPComment {
  id: number;
  post: number;
  parent: number;
  author: number;
  author_name: string;
  author_email?: string;
  author_url: string;
  author_user_agent?: string;
  author_ip?: string;
  date: string;
  date_gmt?: string;
  content: { rendered: string; raw?: string };
  status: string;
  type: string;
  link: string;
  meta?: Record<string, unknown>;
}

export interface NormalizedComment {
  id: number;
  post_id: number;
  parent_id: number | null;
  author_id: number;
  author_name: string;
  author_email: string | null;
  author_url: string;
  date: string;
  content: string;
  status: string;
  type: string;
  link: string;
}

export function normalizeComment(c: WPComment): NormalizedComment {
  return {
    id: c.id,
    post_id: c.post,
    parent_id: c.parent || null,
    author_id: c.author,
    author_name: c.author_name,
    author_email: c.author_email ?? null,
    author_url: c.author_url,
    date: c.date,
    content: c.content?.rendered ?? '',
    status: c.status,
    type: c.type,
    link: c.link,
  };
}
```

- [ ] **Step 2.2: Write failing test for `wp_comments_list`**

```ts
// tests/unit/tools/comments-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import { commentsListTool } from '../../../src/tools/comments/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 10, post: 5, parent: 0, author: 2, author_name: 'Alice',
  author_url: 'https://alice.com', date: '2026-06-01T10:00:00',
  content: { rendered: '<p>Nice post</p>' }, status: 'approved', type: 'comment',
  link: 'https://example.com/post-5#comment-10',
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_comments_list', () => {
  it('returns normalized comments', async () => {
    const client = mockClient([sample]);
    const result = await commentsListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { comments: Array<{ id: number; status: string }> };
      expect(data.comments[0]).toMatchObject({ id: 10, status: 'approved' });
    }
  });

  it('filters by post and status', async () => {
    const client = mockClient([]);
    await commentsListTool(client).handler({ post: 5, status: 'hold' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments');
    expect(call[1].query).toMatchObject({ post: 5, status: 'hold' });
  });

  it('rejects invalid status', async () => {
    const client = mockClient([]);
    const result = await commentsListTool(client).handler({ status: 'bogus' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read tier', async () => {
    const client = mockClient([]);
    await commentsListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 2.3: Run, see fail**

- [ ] **Step 2.4: Implement `src/tools/comments/list.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z.object({
  post: z.number().int().positive().optional(),
  parent: z.number().int().nonnegative().optional(),
  author: z.number().int().positive().optional(),
  status: z.enum(['approved', 'hold', 'spam', 'trash', 'any']).default('approved'),
  type: z.enum(['comment', 'trackback', 'pingback', 'any']).default('comment'),
  search: z.string().optional(),
  per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
  page: z.number().int().min(1).default(1),
  orderby: z.enum(['date', 'date_gmt', 'id', 'include']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();

export function commentsListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_list',
    description: 'List comments with filters: post, parent, author, status (approved/hold/spam/trash/any), type, search, ordering. Hold status = pending moderation.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page, page: input.page,
        orderby: input.orderby, order: input.order,
        status: input.status, type: input.type,
      };
      if (input.post) query.post = input.post;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.author) query.author = input.author;
      if (input.search) query.search = input.search;
      const comments = await client.request<WPComment[]>('/wp/v2/comments', { query });
      return {
        count: comments.length, page: input.page, per_page: input.per_page,
        comments: comments.map(normalizeComment),
      };
    },
  });
}
```

- [ ] **Step 2.5: Run, see green (4 tests).** Commit:

```bash
git add src/tools/comments/helpers/normalize.ts src/tools/comments/list.ts tests/unit/tools/comments-list.test.ts
git commit -m "feat(tools/comments): wp_comments_list with status/type/post/author filters"
```

---

## Task 3: Comments — `wp_comments_get`

**Files:**
- Create: `src/tools/comments/get.ts`, `tests/unit/tools/comments-get.test.ts`

- [ ] **Step 3.1: Test (3 tests covering: returns comment with content, calls /wp/v2/comments/{id} with context=edit, rejects non-integer id):**

```ts
// tests/unit/tools/comments-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import { commentsGetTool } from '../../../src/tools/comments/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 10, post: 5, parent: 0, author: 2, author_name: 'Alice',
  author_email: 'alice@x.com', author_url: 'https://alice.com',
  date: '2026-06-01T10:00:00', content: { rendered: '<p>Hi</p>', raw: 'Hi' },
  status: 'approved', type: 'comment', link: 'https://x.com/p5#c10',
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_comments_get', () => {
  it('returns normalized comment with content', async () => {
    const client = mockClient(sample);
    const result = await commentsGetTool(client).handler({ id: 10 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string; author_email: string };
      expect(data.id).toBe(10);
      expect(data.content).toContain('Hi');
      expect(data.author_email).toBe('alice@x.com');
    }
  });

  it('calls correct endpoint with context=edit', async () => {
    const client = mockClient(sample);
    await commentsGetTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].query).toMatchObject({ context: 'edit' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(sample);
    const result = await commentsGetTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 3.2: Implementation:**

```ts
// src/tools/comments/get.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  context: z.enum(['view', 'edit', 'embed']).default('edit'),
}).strict();

export function commentsGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_get',
    description: 'Fetch a single comment by id, including author email (edit context).',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const comment = await client.request<WPComment>(`/wp/v2/comments/${input.id}`, { query: { context: input.context } });
      return normalizeComment(comment);
    },
  });
}
```

- [ ] **Step 3.3: Commit:**

```bash
git add src/tools/comments/get.ts tests/unit/tools/comments-get.test.ts
git commit -m "feat(tools/comments): wp_comments_get with full author details"
```

---

## Task 4: Comments — `wp_comments_create`

**Files:** `src/tools/comments/create.ts`, `tests/unit/tools/comments-create.test.ts`

- [ ] **Step 4.1: Tests (4: creates a comment, supports replying via parent, requires write-safe, rejects empty content):**

```ts
// tests/unit/tools/comments-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import { commentsCreateTool } from '../../../src/tools/comments/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = {
  id: 99, post: 5, parent: 0, author: 0, author_name: 'Guest',
  author_url: '', date: '2026-06-01T10:00:00',
  content: { rendered: '<p>Hi</p>' }, status: 'hold', type: 'comment',
  link: 'https://x.com',
};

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

describe('wp_comments_create', () => {
  it('creates a comment', async () => {
    const client = mockClient();
    const result = await commentsCreateTool(client).handler({ post: 5, content: 'Hi', author_name: 'Guest', author_email: 'g@x.com' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ post: 5, content: 'Hi' });
  });

  it('supports replying via parent', async () => {
    const client = mockClient();
    await commentsCreateTool(client).handler({ post: 5, content: 'Reply', parent: 10, author_name: 'X', author_email: 'x@x.com' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ parent: 10 });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await commentsCreateTool(client).handler({ post: 5, content: 'Hi', author_name: 'X', author_email: 'x@x.com' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty content', async () => {
    const client = mockClient();
    const result = await commentsCreateTool(client).handler({ post: 5, content: '', author_name: 'X', author_email: 'x@x.com' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 4.2: Implementation:**

```ts
// src/tools/comments/create.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z.object({
  post: z.number().int().positive(),
  content: z.string().min(1, 'content cannot be empty'),
  parent: z.number().int().nonnegative().optional(),
  author: z.number().int().positive().optional(),
  author_name: z.string().min(1).optional(),
  author_email: z.string().email().optional(),
  author_url: z.string().url().optional(),
  author_ip: z.string().optional(),
  author_user_agent: z.string().optional(),
  status: z.enum(['approved', 'hold', 'spam']).optional(),
  date: z.string().datetime({ offset: true }).optional(),
}).strict();

export function commentsCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_create',
    description: 'Create a comment (or reply via parent). When author is omitted, author_name + author_email are required.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPComment>('/wp/v2/comments', {
        method: 'POST', body: input,
        cacheInvalidatePrefixes: ['/wp/v2/comments'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_comments_create', mode: client.config.mode,
        params: { post: input.post, parent: input.parent },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeComment(created);
    },
  });
}
```

- [ ] **Step 4.3: Commit:**
```bash
git add src/tools/comments/create.ts tests/unit/tools/comments-create.test.ts
git commit -m "feat(tools/comments): wp_comments_create with reply-via-parent support"
```

---

## Task 5: Comments — `wp_comments_update` (moderation: approve, spam, trash)

**Files:** `src/tools/comments/update.ts`, `tests/unit/tools/comments-update.test.ts`

- [ ] **Step 5.1: Tests (5: updates status, updates content, requires write-safe, audits, rejects empty patch):**

```ts
// tests/unit/tools/comments-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import { commentsUpdateTool } from '../../../src/tools/comments/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 10, post: 5, parent: 0, author: 2, author_name: 'A',
  author_url: '', date: '2026-06-01', content: { rendered: 'updated' },
  status: 'approved', type: 'comment', link: '',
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

describe('wp_comments_update', () => {
  it('approves a comment', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'approved' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ status: 'approved' });
  });

  it('updates content', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, content: 'New text' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ content: 'New text' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'spam' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'hold' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_comments_update');
  });

  it('rejects when no field provided besides id', async () => {
    const client = mockClient();
    const result = await commentsUpdateTool(client).handler({ id: 10 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 5.2: Implementation:**

```ts
// src/tools/comments/update.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeComment, type WPComment } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(['approved', 'hold', 'spam', 'trash']).optional(),
  content: z.string().min(1).optional(),
  author_name: z.string().min(1).optional(),
  author_email: z.string().email().optional(),
  author_url: z.string().url().optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function commentsUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_update',
    description: 'Update a comment. Moderation actions: status=approved (publish), hold (pending), spam, trash. Can also edit content and author fields.',
    toolset: 'comments',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPComment>(`/wp/v2/comments/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/comments'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_comments_update', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id, status: updated.status } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeComment(updated);
    },
  });
}
```

- [ ] **Step 5.3: Commit:**
```bash
git add src/tools/comments/update.ts tests/unit/tools/comments-update.test.ts
git commit -m "feat(tools/comments): wp_comments_update for moderation (approve/spam/trash) and editing"
```

---

## Task 6: Comments — `wp_comments_delete` + factory + register

**Files:** `src/tools/comments/delete.ts`, `src/tools/comments/index.ts`, `tests/unit/tools/comments-delete.test.ts`, `src/tools/index.ts`

- [ ] **Step 6.1: Tests for delete (4: trash by default, force=true with confirm, wrong confirm errors, audits):**

```ts
// tests/unit/tools/comments-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import { commentsDeleteTool } from '../../../src/tools/comments/delete.js';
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

describe('wp_comments_delete', () => {
  it('trashes by default', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('force=true requires hard-delete + confirm', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({ id: 10, force: true, confirm: 'DELETE_PERMANENTLY_10' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });

  it('force without correct confirm errors confirm_required', async () => {
    const client = mockClient();
    const result = await commentsDeleteTool(client).handler({ id: 10, force: true, confirm: 'NOPE' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({ id: 10 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_comments_delete');
  });
});
```

- [ ] **Step 6.2: Implementation `src/tools/comments/delete.ts`:**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  force: z.boolean().default(false),
  confirm: z.string().optional(),
}).strict();

export function commentsDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_comments_delete',
    description: 'Delete a comment. Default to trash (recoverable). force=true with confirm="DELETE_PERMANENTLY_<id>" permanently deletes (requires MODE=full).',
    toolset: 'comments',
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
      const result = await client.request<unknown>(`/wp/v2/comments/${input.id}`, {
        method: 'DELETE', query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/comments'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_comments_delete', mode: client.config.mode,
        params: { id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: input.id, force: input.force, deleted: true };
    },
  });
}
```

- [ ] **Step 6.3: Factory `src/tools/comments/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { commentsListTool } from './list.js';
import { commentsGetTool } from './get.js';
import { commentsCreateTool } from './create.js';
import { commentsUpdateTool } from './update.js';
import { commentsDeleteTool } from './delete.js';

export function getCommentsTools(client: WPClient): ToolDefinition[] {
  return [
    commentsListTool(client), commentsGetTool(client), commentsCreateTool(client),
    commentsUpdateTool(client), commentsDeleteTool(client),
  ];
}
```

- [ ] **Step 6.4: Register in `src/tools/index.ts`** — add import + `if (allowed.has('comments')) tools.push(...getCommentsTools(client));`

- [ ] **Step 6.5: Commit:**
```bash
git add src/tools/comments/ tests/unit/tools/comments-delete.test.ts src/tools/index.ts
git commit -m "feat(tools/comments): wp_comments_delete + register comments toolset (5 tools)"
```

---

## Task 7: Users — normalize helper + `wp_users_list` + `wp_users_get` + `wp_users_get_current`

**Files:** `src/tools/users/helpers/normalize.ts`, `src/tools/users/{list,get,get-current}.ts`, 3 test files

- [ ] **Step 7.1: Helper `src/tools/users/helpers/normalize.ts`:**

```ts
export interface WPUser {
  id: number;
  username?: string;
  name: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  url: string;
  description: string;
  link: string;
  locale?: string;
  nickname?: string;
  slug: string;
  registered_date?: string;
  roles?: string[];
  avatar_urls?: Record<string, string>;
}

export interface NormalizedUser {
  id: number;
  username: string | null;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  url: string;
  description: string;
  link: string;
  locale: string | null;
  nickname: string | null;
  slug: string;
  registered_date: string | null;
  roles: string[];
  avatar_url: string | null;
}

export function normalizeUser(u: WPUser): NormalizedUser {
  const avatar = u.avatar_urls ? (u.avatar_urls['96'] ?? Object.values(u.avatar_urls)[0] ?? null) : null;
  return {
    id: u.id,
    username: u.username ?? null,
    name: u.name,
    first_name: u.first_name ?? null,
    last_name: u.last_name ?? null,
    email: u.email ?? null,
    url: u.url,
    description: u.description,
    link: u.link,
    locale: u.locale ?? null,
    nickname: u.nickname ?? null,
    slug: u.slug,
    registered_date: u.registered_date ?? null,
    roles: u.roles ?? [],
    avatar_url: avatar,
  };
}
```

- [ ] **Step 7.2: `wp_users_list` tests + impl. Tests (3: returns users, forwards search/roles, requires read):**

```ts
// tests/unit/tools/users-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersListTool } from '../../../src/tools/users/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 1, name: 'Admin', slug: 'admin', url: '', description: '', link: '', roles: ['administrator'] };

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_users_list', () => {
  it('returns normalized users', async () => {
    const client = mockClient([sample]);
    const result = await usersListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { users: Array<{ id: number; roles: string[] }> };
      expect(data.users[0].roles).toContain('administrator');
    }
  });

  it('forwards search and roles', async () => {
    const client = mockClient([]);
    await usersListTool(client).handler({ search: 'sam', roles: ['editor'] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'sam', roles: 'editor' });
  });

  it('requires read', async () => {
    const client = mockClient([]);
    await usersListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/users/list.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({
  search: z.string().optional(),
  roles: z.array(z.string()).optional(),
  who: z.enum(['authors']).optional(),
  per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
  page: z.number().int().min(1).default(1),
  orderby: z.enum(['id', 'name', 'slug', 'registered_date']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
  context: z.enum(['view', 'edit']).default('view'),
}).strict();

export function usersListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_list',
    description: 'List users. Filter by search text, roles (comma-separated array), who=authors (only users who have published posts). Context=edit returns email + locale + capabilities (requires manage_options).',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page, page: input.page,
        orderby: input.orderby, order: input.order, context: input.context,
      };
      if (input.search) query.search = input.search;
      if (input.roles) query.roles = input.roles.join(',');
      if (input.who) query.who = input.who;
      const users = await client.request<WPUser[]>('/wp/v2/users', { query });
      return {
        count: users.length, page: input.page, per_page: input.per_page,
        users: users.map(normalizeUser),
      };
    },
  });
}
```

- [ ] **Step 7.3: `wp_users_get` tests + impl. Tests (3: returns user, calls /users/{id}, requires read):**

```ts
// tests/unit/tools/users-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersGetTool } from '../../../src/tools/users/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 1, name: 'Admin', slug: 'admin', url: '', description: '', link: '', email: 'a@x.com', roles: ['administrator'] };

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_users_get', () => {
  it('returns user with email in edit context', async () => {
    const client = mockClient(sample);
    const result = await usersGetTool(client).handler({ id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { email: string };
      expect(data.email).toBe('a@x.com');
    }
  });

  it('calls /wp/v2/users/{id}', async () => {
    const client = mockClient(sample);
    await usersGetTool(client).handler({ id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/1');
  });

  it('requires read', async () => {
    const client = mockClient(sample);
    await usersGetTool(client).handler({ id: 1 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/users/get.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  context: z.enum(['view', 'edit', 'embed']).default('edit'),
}).strict();

export function usersGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_get',
    description: 'Fetch a single user by id. Edit context returns email, locale, capabilities (requires manage_options).',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const user = await client.request<WPUser>(`/wp/v2/users/${input.id}`, { query: { context: input.context } });
      return normalizeUser(user);
    },
  });
}
```

- [ ] **Step 7.4: `wp_users_get_current` tests + impl. Tests (2: returns current user via /me, requires read):**

```ts
// tests/unit/tools/users-get-current.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersGetCurrentTool } from '../../../src/tools/users/get-current.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 5, name: 'Me', slug: 'me', url: '', description: '', link: '', email: 'me@x.com', roles: ['administrator'] };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_users_get_current', () => {
  it('calls /wp/v2/users/me and returns the user', async () => {
    const client = mockClient();
    const result = await usersGetCurrentTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number };
      expect(data.id).toBe(5);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/users/me');
  });

  it('requires read', async () => {
    const client = mockClient();
    await usersGetCurrentTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/users/get-current.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({}).strict();

export function usersGetCurrentTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_get_current',
    description: 'Return the user associated with the Application Password used to authenticate. Useful for "whoami" checks and discovering current role/capabilities.',
    toolset: 'users',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const user = await client.request<WPUser>('/wp/v2/users/me', { query: { context: 'edit' } });
      return normalizeUser(user);
    },
  });
}
```

- [ ] **Step 7.5: Commit:**
```bash
git add src/tools/users/helpers/ src/tools/users/list.ts src/tools/users/get.ts src/tools/users/get-current.ts tests/unit/tools/users-list.test.ts tests/unit/tools/users-get.test.ts tests/unit/tools/users-get-current.test.ts
git commit -m "feat(tools/users): list + get + get_current (whoami) read tools"
```

---

## Task 8: Users — create, update, delete + factory + register

**Files:** `src/tools/users/{create,update,delete,index}.ts`, 3 test files, modify `src/tools/index.ts`

- [ ] **Step 8.1: `wp_users_create` — tests (4: creates user, requires write-safe, audits, rejects empty username/email):**

```ts
// tests/unit/tools/users-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersCreateTool } from '../../../src/tools/users/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = { id: 99, name: 'New', slug: 'new', url: '', description: '', link: '', roles: ['subscriber'] };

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

describe('wp_users_create', () => {
  it('creates a user', async () => {
    const client = mockClient();
    const result = await usersCreateTool(client).handler({ username: 'new', email: 'n@x.com', password: 'strong-pass-123!@' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ username: 'new', email: 'n@x.com' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await usersCreateTool(client).handler({ username: 'x', email: 'x@x.com', password: 'abcdefghij1!' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits create', async () => {
    const client = mockClient();
    await usersCreateTool(client).handler({ username: 'x', email: 'x@x.com', password: 'abcdefghij1!' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_users_create');
  });

  it('rejects invalid email', async () => {
    const client = mockClient();
    const result = await usersCreateTool(client).handler({ username: 'x', email: 'not-an-email', password: 'abc' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/users/create.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({
  username: z.string().min(1).max(60),
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  url: z.string().url().optional(),
  description: z.string().optional(),
  locale: z.string().optional(),
  nickname: z.string().optional(),
  slug: z.string().optional(),
  roles: z.array(z.string()).optional(),
}).strict();

export function usersCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_create',
    description: 'Create a new WordPress user. Required: username, email, password. Optional: name, first_name, last_name, url, description, roles. Roles default to subscriber.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPUser>('/wp/v2/users', {
        method: 'POST', body: input,
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_users_create', mode: client.config.mode,
        params: { username: input.username, email: input.email, roles: input.roles },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeUser(created);
    },
  });
}
```

- [ ] **Step 8.2: `wp_users_update` — tests (4: partial update, role change, requires write-safe, rejects empty patch):**

```ts
// tests/unit/tools/users-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersUpdateTool } from '../../../src/tools/users/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 5, name: 'Updated', slug: 'updated', url: '', description: '', link: '', roles: ['editor'] };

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

describe('wp_users_update', () => {
  it('updates name only', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, name: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/5');
    expect(call[1].body).toEqual({ name: 'Updated' });
  });

  it('changes role', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, roles: ['editor'] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ roles: ['editor'] });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects no fields besides id', async () => {
    const client = mockClient();
    const result = await usersUpdateTool(client).handler({ id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/users/update.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeUser, type WPUser } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  name: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  url: z.string().url().optional(),
  description: z.string().optional(),
  locale: z.string().optional(),
  nickname: z.string().optional(),
  slug: z.string().optional(),
  roles: z.array(z.string()).optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function usersUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_update',
    description: 'Partially update a user by id. Can change profile fields, password, or roles. Self-update permitted; updating other users requires elevated capabilities.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPUser>(`/wp/v2/users/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_users_update', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeUser(updated);
    },
  });
}
```

- [ ] **Step 8.3: `wp_users_delete` — tests (4: requires reassign, hard-delete tier, confirm required, audits). User delete in WP REST ALWAYS requires `force=true` AND `reassign=<id>`. There is no trash for users:**

```ts
// tests/unit/tools/users-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import { usersDeleteTool } from '../../../src/tools/users/delete.js';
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

describe('wp_users_delete', () => {
  it('requires confirm token format DELETE_USER_<id>', async () => {
    const client = mockClient();
    const result = await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('deletes with correct confirm and reassign', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true, reassign: 1 });
  });

  it('requires hard-delete tier', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });

  it('audits', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_users_delete');
  });
});
```

```ts
// src/tools/users/delete.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  reassign: z.number().int().positive(),
  confirm: z.string(),
}).strict();

export function usersDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_users_delete',
    description: 'Delete a user (WP REST has no trash for users — always permanent). Required: id, reassign (user id to inherit deleted user\'s content), confirm="DELETE_USER_<id>". Requires MODE=full.',
    toolset: 'users',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_USER_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError('confirm_required', `User delete requires confirm="${expected}". Got: ${input.confirm}`, { expected_confirm: expected });
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/users/${input.id}`, {
        method: 'DELETE',
        query: { force: true, reassign: input.reassign },
        cacheInvalidatePrefixes: ['/wp/v2/users'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_users_delete', mode: client.config.mode,
        params: { id: input.id, reassign: input.reassign },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: input.id, reassigned_to: input.reassign, deleted: true };
    },
  });
}
```

- [ ] **Step 8.4: Factory `src/tools/users/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { usersListTool } from './list.js';
import { usersGetTool } from './get.js';
import { usersGetCurrentTool } from './get-current.js';
import { usersCreateTool } from './create.js';
import { usersUpdateTool } from './update.js';
import { usersDeleteTool } from './delete.js';

export function getUsersTools(client: WPClient): ToolDefinition[] {
  return [
    usersListTool(client), usersGetTool(client), usersGetCurrentTool(client),
    usersCreateTool(client), usersUpdateTool(client), usersDeleteTool(client),
  ];
}
```

- [ ] **Step 8.5: Register in `src/tools/index.ts`** — add import + `if (allowed.has('users')) tools.push(...getUsersTools(client));`

- [ ] **Step 8.6: Commit:**
```bash
git add src/tools/users/ tests/unit/tools/users-create.test.ts tests/unit/tools/users-update.test.ts tests/unit/tools/users-delete.test.ts src/tools/index.ts
git commit -m "feat(tools/users): create/update/delete + register users toolset (6 tools)"
```

---

## Task 9: Discovery — post types, taxonomies, statuses, site capabilities

**Files:** `src/tools/discovery/{index,post-types,taxonomies,statuses,site-capabilities}.ts`, 4 test files

- [ ] **Step 9.1: `wp_get_post_types` tests + impl:**

```ts
// tests/unit/tools/discovery-post-types.test.ts
import { describe, it, expect, vi } from 'vitest';
import { discoveryPostTypesTool } from '../../../src/tools/discovery/post-types.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  post: { name: 'Posts', slug: 'post', rest_base: 'posts', hierarchical: false, taxonomies: ['category', 'post_tag'], supports: { title: true, editor: true } },
  page: { name: 'Pages', slug: 'page', rest_base: 'pages', hierarchical: true, taxonomies: [], supports: { title: true } },
  product: { name: 'Products', slug: 'product', rest_base: 'product', hierarchical: false, taxonomies: ['product_cat'], supports: { title: true } },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_post_types', () => {
  it('returns list of post types', async () => {
    const client = mockClient();
    const result = await discoveryPostTypesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { types: Array<{ slug: string; rest_base: string }> };
      expect(data.types.length).toBe(3);
      expect(data.types.find((t) => t.slug === 'product')).toBeDefined();
    }
  });

  it('requires read', async () => {
    const client = mockClient();
    await discoveryPostTypesTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/discovery/post-types.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPType {
  name: string; slug: string; rest_base?: string; rest_namespace?: string;
  hierarchical?: boolean; taxonomies?: string[]; supports?: Record<string, boolean>;
  description?: string; icon?: string | null;
}

export function discoveryPostTypesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_post_types',
    description: 'List all post types registered on this site, including built-in (post, page) and custom (WooCommerce products, ACF CPTs, etc.). Returns rest_base, hierarchy, supported features, taxonomies. Use this before wp_cpt_* tools.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const obj = await client.request<Record<string, WPType>>('/wp/v2/types');
      const types = Object.values(obj).map((t) => ({
        slug: t.slug,
        name: t.name,
        rest_base: t.rest_base ?? t.slug,
        rest_namespace: t.rest_namespace ?? 'wp/v2',
        hierarchical: t.hierarchical ?? false,
        taxonomies: t.taxonomies ?? [],
        supports: t.supports ?? {},
        description: t.description ?? '',
      }));
      return { count: types.length, types };
    },
  });
}
```

- [ ] **Step 9.2: `wp_get_taxonomies` tests + impl:**

```ts
// tests/unit/tools/discovery-taxonomies.test.ts
import { describe, it, expect, vi } from 'vitest';
import { discoveryTaxonomiesTool } from '../../../src/tools/discovery/taxonomies.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  category: { name: 'Categories', slug: 'category', rest_base: 'categories', types: ['post'], hierarchical: true },
  post_tag: { name: 'Tags', slug: 'post_tag', rest_base: 'tags', types: ['post'], hierarchical: false },
  product_cat: { name: 'Product cats', slug: 'product_cat', rest_base: 'product_cat', types: ['product'], hierarchical: true },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_taxonomies', () => {
  it('returns taxonomies including custom', async () => {
    const client = mockClient();
    const result = await discoveryTaxonomiesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { taxonomies: Array<{ slug: string }> };
      expect(data.taxonomies.find((t) => t.slug === 'product_cat')).toBeDefined();
    }
  });

  it('filters by post type', async () => {
    const client = mockClient();
    await discoveryTaxonomiesTool(client).handler({ type: 'product' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect((req.mock.calls[0][1] as { query: Record<string, unknown> }).query).toMatchObject({ type: 'product' });
  });
});
```

```ts
// src/tools/discovery/taxonomies.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  type: z.string().optional(),
}).strict();

interface WPTaxonomy {
  name: string; slug: string; rest_base?: string; rest_namespace?: string;
  types?: string[]; hierarchical?: boolean; description?: string;
}

export function discoveryTaxonomiesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_taxonomies',
    description: 'List all taxonomies registered on this site, including custom (e.g., product_cat for WooCommerce). Optional type filter to list only taxonomies associated with a given post type.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {};
      if (input.type) query.type = input.type;
      const obj = await client.request<Record<string, WPTaxonomy>>('/wp/v2/taxonomies', { query });
      const taxonomies = Object.values(obj).map((t) => ({
        slug: t.slug, name: t.name,
        rest_base: t.rest_base ?? t.slug,
        rest_namespace: t.rest_namespace ?? 'wp/v2',
        types: t.types ?? [],
        hierarchical: t.hierarchical ?? false,
        description: t.description ?? '',
      }));
      return { count: taxonomies.length, taxonomies };
    },
  });
}
```

- [ ] **Step 9.3: `wp_get_post_statuses` tests + impl:**

```ts
// tests/unit/tools/discovery-statuses.test.ts
import { describe, it, expect, vi } from 'vitest';
import { discoveryStatusesTool } from '../../../src/tools/discovery/statuses.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  publish: { name: 'Published', slug: 'publish', public: true, queryable: true },
  draft: { name: 'Draft', slug: 'draft', public: false, queryable: false },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_post_statuses', () => {
  it('returns statuses', async () => {
    const client = mockClient();
    const result = await discoveryStatusesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { statuses: Array<{ slug: string }> };
      expect(data.statuses.length).toBe(2);
    }
  });
});
```

```ts
// src/tools/discovery/statuses.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPStatus {
  name: string; slug: string; public?: boolean; queryable?: boolean;
  protected?: boolean; private?: boolean; show_in_list?: boolean;
}

export function discoveryStatusesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_post_statuses',
    description: 'List all available post statuses (built-in: publish/draft/pending/private/future and any custom statuses).',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const obj = await client.request<Record<string, WPStatus>>('/wp/v2/statuses');
      const statuses = Object.values(obj).map((s) => ({
        slug: s.slug, name: s.name,
        public: s.public ?? false, queryable: s.queryable ?? false,
        protected: s.protected ?? false, private: s.private ?? false,
      }));
      return { count: statuses.length, statuses };
    },
  });
}
```

- [ ] **Step 9.4: `wp_get_site_capabilities` — combined site capabilities probe. Tests (2: returns capabilities, requires read):**

```ts
// tests/unit/tools/discovery-site-capabilities.test.ts
import { describe, it, expect, vi } from 'vitest';
import { discoverySiteCapabilitiesTool } from '../../../src/tools/discovery/site-capabilities.js';
import type { WPClient } from '../../../src/wp-client.js';

const types = { post: { rest_base: 'posts' }, product: { rest_base: 'product' } };
const taxonomies = { category: { rest_base: 'categories' }, product_cat: { rest_base: 'product_cat' } };

function mockClient(): WPClient {
  return {
    request: vi.fn(async (path: string) => {
      if (path === '/wp/v2/types') return types;
      if (path === '/wp/v2/taxonomies') return taxonomies;
      if (path === '/') return { namespaces: ['wp/v2', 'mcp/v1'] };
      return null;
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_site_capabilities', () => {
  it('returns combined capabilities summary', async () => {
    const client = mockClient();
    const result = await discoverySiteCapabilitiesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { post_types: string[]; taxonomies: string[]; bridge_installed: boolean };
      expect(data.post_types).toContain('product');
      expect(data.taxonomies).toContain('product_cat');
      expect(data.bridge_installed).toBe(true);
    }
  });

  it('requires read', async () => {
    const client = mockClient();
    await discoverySiteCapabilitiesTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/discovery/site-capabilities.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

export function discoverySiteCapabilitiesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_site_capabilities',
    description: 'High-level summary of what this WP install supports: list of post types (slugs only), taxonomies (slugs only), REST API namespaces, whether the mcp-wordpress-bridge plugin is installed. Useful as a single "what can I do here?" probe.',
    toolset: 'discovery',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const [types, taxonomies, root] = await Promise.all([
        client.request<Record<string, { rest_base?: string }>>('/wp/v2/types'),
        client.request<Record<string, { rest_base?: string }>>('/wp/v2/taxonomies'),
        client.request<{ namespaces?: string[] }>('/'),
      ]);
      const namespaces = root.namespaces ?? [];
      return {
        post_types: Object.keys(types),
        taxonomies: Object.keys(taxonomies),
        rest_namespaces: namespaces,
        bridge_installed: namespaces.includes('mcp/v1'),
        yoast_installed: namespaces.includes('yoast/v1'),
        rankmath_installed: namespaces.includes('rankmath/v1'),
      };
    },
  });
}
```

- [ ] **Step 9.5: Factory `src/tools/discovery/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { discoveryPostTypesTool } from './post-types.js';
import { discoveryTaxonomiesTool } from './taxonomies.js';
import { discoveryStatusesTool } from './statuses.js';
import { discoverySiteCapabilitiesTool } from './site-capabilities.js';

export function getDiscoveryTools(client: WPClient): ToolDefinition[] {
  return [
    discoveryPostTypesTool(client),
    discoveryTaxonomiesTool(client),
    discoveryStatusesTool(client),
    discoverySiteCapabilitiesTool(client),
  ];
}
```

- [ ] **Step 9.6: Register in `src/tools/index.ts`** — `if (allowed.has('discovery')) tools.push(...getDiscoveryTools(client));`

- [ ] **Step 9.7: Commit:**
```bash
git add src/tools/discovery/ tests/unit/tools/discovery-*.test.ts src/tools/index.ts
git commit -m "feat(tools/discovery): post_types, taxonomies, statuses, site_capabilities (4 tools)"
```

---

## Task 10: CPT — generic CRUD over any post type

**Files:** `src/tools/cpt/{list,get,create,update,delete,index}.ts`, 5 test files

All CPT tools take a `post_type` parameter (which must match a `rest_base` from `wp_get_post_types`). Internally they hit `/wp/v2/{rest_base}` endpoints.

- [ ] **Step 10.1: `wp_cpt_list` — list any CPT. Tests (3: lists products, requires post_type, requires read):**

```ts
// tests/unit/tools/cpt-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import { cptListTool } from '../../../src/tools/cpt/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = [{ id: 1, type: 'product', title: { rendered: 'Widget' }, slug: 'widget', status: 'publish', date: '2026-06-01', modified: '2026-06-01', link: 'https://x.com/widget', meta: {} }];

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall { 0: string; 1: { query: Record<string, unknown> } }

describe('wp_cpt_list', () => {
  it('lists items of a custom post type', async () => {
    const client = mockClient(sample);
    const result = await cptListTool(client).handler({ post_type: 'product' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product');
  });

  it('rejects when post_type missing', async () => {
    const client = mockClient(sample);
    const result = await cptListTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read', async () => {
    const client = mockClient(sample);
    await cptListTool(client).handler({ post_type: 'product' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/cpt/list.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_type: z.string().min(1).max(40).regex(/^[a-z0-9_-]+$/, 'post_type must match the REST base from wp_get_post_types'),
  status: z.string().default('publish'),
  per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
  page: z.number().int().min(1).default(1),
  search: z.string().optional(),
  orderby: z.enum(['date', 'modified', 'title', 'id']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();

interface CPTItem {
  id: number; type: string; title: { rendered: string };
  slug: string; status: string; date: string; modified: string;
  link: string; meta?: Record<string, unknown>;
  content?: { rendered: string }; excerpt?: { rendered: string };
}

export function cptListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_list',
    description: 'List items of any registered Custom Post Type. The post_type parameter must match the rest_base value returned by wp_get_post_types (e.g., "product" for WooCommerce, "event" for The Events Calendar). For built-in posts/pages, prefer wp_posts_list / wp_pages_list.',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        status: input.status, per_page: input.per_page, page: input.page,
        orderby: input.orderby, order: input.order,
      };
      if (input.search) query.search = input.search;
      const items = await client.request<CPTItem[]>(`/wp/v2/${input.post_type}`, { query });
      return {
        post_type: input.post_type, count: items.length,
        page: input.page, per_page: input.per_page,
        items: items.map((i) => ({
          id: i.id, type: i.type, title: i.title?.rendered ?? '',
          slug: i.slug, status: i.status, date: i.date, modified: i.modified,
          link: i.link, meta: i.meta ?? {},
        })),
      };
    },
  });
}
```

- [ ] **Step 10.2: `wp_cpt_get` — tests (2: returns item with content, calls correct endpoint):**

```ts
// tests/unit/tools/cpt-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import { cptGetTool } from '../../../src/tools/cpt/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 1, type: 'product', title: { rendered: 'W' }, content: { rendered: '<p>Hi</p>', raw: 'Hi', protected: false }, slug: 'w', status: 'publish', date: '', modified: '', link: '', meta: {} };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_cpt_get', () => {
  it('returns item with content', async () => {
    const client = mockClient();
    const result = await cptGetTool(client).handler({ post_type: 'product', id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.id).toBe(1);
      expect(data.content).toContain('Hi');
    }
  });

  it('calls /wp/v2/product/1', async () => {
    const client = mockClient();
    await cptGetTool(client).handler({ post_type: 'product', id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/product/1');
  });
});
```

```ts
// src/tools/cpt/get.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_type: z.string().min(1).regex(/^[a-z0-9_-]+$/),
  id: z.number().int().positive(),
  context: z.enum(['view', 'edit', 'embed']).default('edit'),
}).strict();

interface CPTItem {
  id: number; type: string; title: { rendered: string };
  content?: { rendered: string; raw?: string; protected: boolean };
  slug: string; status: string; date: string; modified: string; link: string;
  meta?: Record<string, unknown>;
}

export function cptGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_get',
    description: 'Fetch a single item of a Custom Post Type by id. post_type must match rest_base from wp_get_post_types.',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const item = await client.request<CPTItem>(`/wp/v2/${input.post_type}/${input.id}`, { query: { context: input.context } });
      return {
        id: item.id, type: item.type, title: item.title?.rendered ?? '',
        content: item.content?.rendered ?? '', slug: item.slug,
        status: item.status, date: item.date, modified: item.modified,
        link: item.link, meta: item.meta ?? {},
      };
    },
  });
}
```

- [ ] **Step 10.3: `wp_cpt_create` — tests (3: creates, requires write-safe, audits):**

```ts
// tests/unit/tools/cpt-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import { cptCreateTool } from '../../../src/tools/cpt/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = { id: 99, type: 'product', title: { rendered: 'New' }, slug: 'new', status: 'draft', date: '', modified: '', link: '', meta: {} };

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

describe('wp_cpt_create', () => {
  it('creates an item', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'New' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product');
    expect(call[1].method).toBe('POST');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_cpt_create');
  });
});
```

```ts
// src/tools/cpt/create.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_type: z.string().min(1).regex(/^[a-z0-9_-]+$/),
  title: z.string().min(1).max(300),
  content: z.string().optional(),
  excerpt: z.string().optional(),
  status: z.string().default('draft'),
  slug: z.string().optional(),
  meta: z.record(z.unknown()).optional(),
}).strict();

interface CPTItem { id: number; type: string; status: string; }

export function cptCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_create',
    description: 'Create a new item of any Custom Post Type. Required: post_type, title. Defaults to draft status. Pass meta object to set custom fields (subject to register_post_meta + show_in_rest registration on the WP side).',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { post_type, ...body } = input;
      const startedAt = Date.now();
      const created = await client.request<CPTItem>(`/wp/v2/${post_type}`, {
        method: 'POST', body,
        cacheInvalidatePrefixes: [`/wp/v2/${post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_cpt_create', mode: client.config.mode,
        params: { post_type, title: input.title, status: input.status },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: created.id, type: created.type, status: created.status };
    },
  });
}
```

- [ ] **Step 10.4: `wp_cpt_update` — tests + impl mirroring `wp_posts_update` but generic:**

```ts
// tests/unit/tools/cpt-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import { cptUpdateTool } from '../../../src/tools/cpt/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 5, type: 'product', status: 'publish' };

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

describe('wp_cpt_update', () => {
  it('partial update', async () => {
    const client = mockClient();
    await cptUpdateTool(client).handler({ post_type: 'product', id: 5, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product/5');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await cptUpdateTool(client).handler({ post_type: 'product', id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/cpt/update.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({
  post_type: z.string().min(1).regex(/^[a-z0-9_-]+$/),
  id: z.number().int().positive(),
  title: z.string().min(1).max(300).optional(),
  content: z.string().optional(),
  excerpt: z.string().optional(),
  status: z.string().optional(),
  slug: z.string().optional(),
  meta: z.record(z.unknown()).optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'post_type' && k !== 'id').length > 0,
  { message: 'at least one field besides post_type and id is required' }
);

interface CPTItem { id: number; type: string; status: string; }

export function cptUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_update',
    description: 'Partially update an item of any CPT. Only fields provided are changed.',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { post_type, id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<CPTItem>(`/wp/v2/${post_type}/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: [`/wp/v2/${post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_cpt_update', mode: client.config.mode,
        params: { post_type, id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: updated.id, type: updated.type, status: updated.status };
    },
  });
}
```

- [ ] **Step 10.5: `wp_cpt_delete` — tests (3: trash by default, force+confirm, audits):**

```ts
// tests/unit/tools/cpt-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import { cptDeleteTool } from '../../../src/tools/cpt/delete.js';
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

describe('wp_cpt_delete', () => {
  it('trashes by default', async () => {
    const client = mockClient();
    await cptDeleteTool(client).handler({ post_type: 'product', id: 5 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('force requires confirm', async () => {
    const client = mockClient();
    const result = await cptDeleteTool(client).handler({ post_type: 'product', id: 5, force: true, confirm: 'NOPE' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits', async () => {
    const client = mockClient();
    await cptDeleteTool(client).handler({ post_type: 'product', id: 5 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_cpt_delete');
  });
});
```

```ts
// src/tools/cpt/delete.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  post_type: z.string().min(1).regex(/^[a-z0-9_-]+$/),
  id: z.number().int().positive(),
  force: z.boolean().default(false),
  confirm: z.string().optional(),
}).strict();

export function cptDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_delete',
    description: 'Delete an item of any CPT. Default to trash. force=true with confirm="DELETE_PERMANENTLY_<id>" for hard delete (requires MODE=full).',
    toolset: 'cpt',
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
      const result = await client.request<unknown>(`/wp/v2/${input.post_type}/${input.id}`, {
        method: 'DELETE', query: { force: input.force },
        cacheInvalidatePrefixes: [`/wp/v2/${input.post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_cpt_delete', mode: client.config.mode,
        params: { post_type: input.post_type, id: input.id, force: input.force },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { post_type: input.post_type, id: input.id, force: input.force, deleted: true };
    },
  });
}
```

- [ ] **Step 10.6: Factory `src/tools/cpt/index.ts`:**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { cptListTool } from './list.js';
import { cptGetTool } from './get.js';
import { cptCreateTool } from './create.js';
import { cptUpdateTool } from './update.js';
import { cptDeleteTool } from './delete.js';

export function getCptTools(client: WPClient): ToolDefinition[] {
  return [cptListTool(client), cptGetTool(client), cptCreateTool(client), cptUpdateTool(client), cptDeleteTool(client)];
}
```

- [ ] **Step 10.7: Register in `src/tools/index.ts`** — `if (allowed.has('cpt')) tools.push(...getCptTools(client));`

- [ ] **Step 10.8: Commit:**
```bash
git add src/tools/cpt/ tests/unit/tools/cpt-*.test.ts src/tools/index.ts
git commit -m "feat(tools/cpt): generic CRUD for any custom post type (5 tools)"
```

---

## Task 11: Taxonomies completeness — get/update/delete for categories

**Files:** `src/tools/taxonomies/{get-category,update-category,delete-category}.ts`, 3 test files

- [ ] **Step 11.1: `wp_taxonomies_get_category`:**

```ts
// tests/unit/tools/tax-get-category.test.ts
import { describe, it, expect, vi } from 'vitest';
import { getCategoryTool } from '../../../src/tools/taxonomies/get-category.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 5, count: 12, description: 'Tech', link: '', name: 'Tech', slug: 'tech', taxonomy: 'category', parent: 0 };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_taxonomies_get_category', () => {
  it('returns the category', async () => {
    const client = mockClient();
    const result = await getCategoryTool(client).handler({ id: 5 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; name: string };
      expect(data).toMatchObject({ id: 5, name: 'Tech' });
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/categories/5');
  });

  it('requires read', async () => {
    const client = mockClient();
    await getCategoryTool(client).handler({ id: 5 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

```ts
// src/tools/taxonomies/get-category.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function getCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_get_category',
    description: 'Fetch a single category by id.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const term = await client.request<WPTerm>(`/wp/v2/categories/${input.id}`);
      return normalizeTerm(term);
    },
  });
}
```

- [ ] **Step 11.2: `wp_taxonomies_update_category` — partial update (name, slug, description, parent):**

```ts
// tests/unit/tools/tax-update-category.test.ts
import { describe, it, expect, vi } from 'vitest';
import { updateCategoryTool } from '../../../src/tools/taxonomies/update-category.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 5, count: 12, description: 'Updated', link: '', name: 'Tech 2', slug: 'tech', taxonomy: 'category', parent: 0 };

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

describe('wp_taxonomies_update_category', () => {
  it('updates name', async () => {
    const client = mockClient();
    await updateCategoryTool(client).handler({ id: 5, name: 'Tech 2' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories/5');
    expect(call[1].body).toEqual({ name: 'Tech 2' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await updateCategoryTool(client).handler({ id: 5, name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateCategoryTool(client).handler({ id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/taxonomies/update-category.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(200).optional(),
  slug: z.string().optional(),
  description: z.string().optional(),
  parent: z.number().int().nonnegative().optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function updateCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_update_category',
    description: 'Update a category. Can change name, slug, description, or re-parent.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPTerm>(`/wp/v2/categories/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/categories'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_taxonomies_update_category', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeTerm(updated);
    },
  });
}
```

- [ ] **Step 11.3: `wp_taxonomies_delete_category` — terms ALWAYS require force=true on WP REST:**

```ts
// tests/unit/tools/tax-delete-category.test.ts
import { describe, it, expect, vi } from 'vitest';
import { deleteCategoryTool } from '../../../src/tools/taxonomies/delete-category.js';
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

describe('wp_taxonomies_delete_category', () => {
  it('requires confirm token', async () => {
    const client = mockClient();
    const result = await deleteCategoryTool(client).handler({ id: 5, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('deletes with correct confirm', async () => {
    const client = mockClient();
    await deleteCategoryTool(client).handler({ id: 5, confirm: 'DELETE_CATEGORY_5' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true });
  });

  it('requires hard-delete tier', async () => {
    const client = mockClient();
    await deleteCategoryTool(client).handler({ id: 5, confirm: 'DELETE_CATEGORY_5' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });
});
```

```ts
// src/tools/taxonomies/delete-category.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  confirm: z.string(),
}).strict();

export function deleteCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_delete_category',
    description: 'Delete a category (WP REST has no trash for terms — always permanent). Required: confirm="DELETE_CATEGORY_<id>". Requires MODE=full. Posts in this category are NOT deleted; they lose the category assignment.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_CATEGORY_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError('confirm_required', `Delete category requires confirm="${expected}". Got: ${input.confirm}`, { expected_confirm: expected });
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/categories/${input.id}`, {
        method: 'DELETE', query: { force: true },
        cacheInvalidatePrefixes: ['/wp/v2/categories'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_taxonomies_delete_category', mode: client.config.mode,
        params: { id: input.id },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: input.id, deleted: true };
    },
  });
}
```

- [ ] **Step 11.4: Commit:**
```bash
git add src/tools/taxonomies/get-category.ts src/tools/taxonomies/update-category.ts src/tools/taxonomies/delete-category.ts tests/unit/tools/tax-get-category.test.ts tests/unit/tools/tax-update-category.test.ts tests/unit/tools/tax-delete-category.test.ts
git commit -m "feat(tools/taxonomies): get/update/delete for categories"
```

---

## Task 12: Taxonomies completeness — get/update/delete for tags

**Files:** `src/tools/taxonomies/{get-tag,update-tag,delete-tag}.ts`, 3 test files

Mirror Task 11 but for tags. Endpoints: `/wp/v2/tags/{id}`. Confirm token format: `DELETE_TAG_<id>`. Tags have no `parent`.

- [ ] **Step 12.1: `wp_taxonomies_get_tag`** — same structure as get-category but for /wp/v2/tags/{id}, no parent in schema.

```ts
// tests/unit/tools/tax-get-tag.test.ts
import { describe, it, expect, vi } from 'vitest';
import { getTagTool } from '../../../src/tools/taxonomies/get-tag.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = { id: 22, count: 4, description: '', link: '', name: 'SEO', slug: 'seo', taxonomy: 'post_tag' };

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_taxonomies_get_tag', () => {
  it('returns the tag', async () => {
    const client = mockClient();
    const result = await getTagTool(client).handler({ id: 22 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number };
      expect(data.id).toBe(22);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/tags/22');
  });
});
```

```ts
// src/tools/taxonomies/get-tag.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({ id: z.number().int().positive() }).strict();

export function getTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_get_tag',
    description: 'Fetch a single tag by id.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const term = await client.request<WPTerm>(`/wp/v2/tags/${input.id}`);
      return normalizeTerm(term);
    },
  });
}
```

- [ ] **Step 12.2: `wp_taxonomies_update_tag`** — partial update of name/slug/description (no parent for tags):

```ts
// tests/unit/tools/tax-update-tag.test.ts
import { describe, it, expect, vi } from 'vitest';
import { updateTagTool } from '../../../src/tools/taxonomies/update-tag.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 22, count: 4, description: 'New', link: '', name: 'SEO!', slug: 'seo', taxonomy: 'post_tag' };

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

describe('wp_taxonomies_update_tag', () => {
  it('updates name', async () => {
    const client = mockClient();
    await updateTagTool(client).handler({ id: 22, name: 'SEO!' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags/22');
    expect(call[1].body).toEqual({ name: 'SEO!' });
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateTagTool(client).handler({ id: 22 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

```ts
// src/tools/taxonomies/update-tag.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(200).optional(),
  slug: z.string().optional(),
  description: z.string().optional(),
}).strict().refine(
  (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
  { message: 'at least one field besides id is required' }
);

export function updateTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_update_tag',
    description: 'Update a tag. Can change name, slug, or description.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPTerm>(`/wp/v2/tags/${id}`, {
        method: 'POST', body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/tags'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_taxonomies_update_tag', mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return normalizeTerm(updated);
    },
  });
}
```

- [ ] **Step 12.3: `wp_taxonomies_delete_tag`** — same pattern as delete-category but DELETE_TAG_<id>:

```ts
// tests/unit/tools/tax-delete-tag.test.ts
import { describe, it, expect, vi } from 'vitest';
import { deleteTagTool } from '../../../src/tools/taxonomies/delete-tag.js';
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

describe('wp_taxonomies_delete_tag', () => {
  it('requires confirm token', async () => {
    const client = mockClient();
    const result = await deleteTagTool(client).handler({ id: 22, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
  });

  it('deletes with correct confirm', async () => {
    const client = mockClient();
    await deleteTagTool(client).handler({ id: 22, confirm: 'DELETE_TAG_22' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags/22');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true });
  });
});
```

```ts
// src/tools/taxonomies/delete-tag.ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({
  id: z.number().int().positive(),
  confirm: z.string(),
}).strict();

export function deleteTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_delete_tag',
    description: 'Delete a tag (always permanent — no trash). Required: confirm="DELETE_TAG_<id>". Requires MODE=full.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      const expected = `DELETE_TAG_${input.id}`;
      if (input.confirm !== expected) {
        throw new WPError('confirm_required', `Delete tag requires confirm="${expected}". Got: ${input.confirm}`, { expected_confirm: expected });
      }
      client.modeGuard.require('hard-delete');
      const startedAt = Date.now();
      const result = await client.request<unknown>(`/wp/v2/tags/${input.id}`, {
        method: 'DELETE', query: { force: true },
        cacheInvalidatePrefixes: ['/wp/v2/tags'],
      });
      await client.audit.write({
        ts: new Date().toISOString(), tool: 'wp_taxonomies_delete_tag', mode: client.config.mode,
        params: { id: input.id },
        result: { ok: true, data: result },
        duration_ms: Date.now() - startedAt, request_id: requestId,
      });
      return { id: input.id, deleted: true };
    },
  });
}
```

- [ ] **Step 12.4: Update `src/tools/taxonomies/index.ts` to register all 11 tools (5 existing + 6 new):**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { listCategoriesTool } from './list-categories.js';
import { createCategoryTool } from './create-category.js';
import { listTagsTool } from './list-tags.js';
import { createTagTool } from './create-tag.js';
import { assignToPostTool } from './assign-to-post.js';
import { getCategoryTool } from './get-category.js';
import { updateCategoryTool } from './update-category.js';
import { deleteCategoryTool } from './delete-category.js';
import { getTagTool } from './get-tag.js';
import { updateTagTool } from './update-tag.js';
import { deleteTagTool } from './delete-tag.js';

export function getTaxonomiesTools(client: WPClient): ToolDefinition[] {
  return [
    listCategoriesTool(client), getCategoryTool(client), createCategoryTool(client),
    updateCategoryTool(client), deleteCategoryTool(client),
    listTagsTool(client), getTagTool(client), createTagTool(client),
    updateTagTool(client), deleteTagTool(client),
    assignToPostTool(client),
  ];
}
```

- [ ] **Step 12.5: Commit:**
```bash
git add src/tools/taxonomies/get-tag.ts src/tools/taxonomies/update-tag.ts src/tools/taxonomies/delete-tag.ts src/tools/taxonomies/index.ts tests/unit/tools/tax-get-tag.test.ts tests/unit/tools/tax-update-tag.test.ts tests/unit/tools/tax-delete-tag.test.ts
git commit -m "feat(tools/taxonomies): get/update/delete for tags + register all 11 tools"
```

---

## Task 13: Full QA gate + README + tag `v1.1.0-rc1`

- [ ] **Step 13.1: Run all gates:**

```bash
npm run lint && npm run type-check && npm test && npm run build && npm run format:check
```

All clean. Expected: **264 + 4+3+4+5+4 (comments=20) + 3+3+2+4+4+4 (users=20) + 2+2+1+2 (discovery=7) + 3+2+3+2+3 (cpt=13) + 2+3+3+1+2+2 (tax-completeness=13) = approximately 337 tests**.

The exact count may vary by ±5 depending on how individual `it()` blocks expand. Accept any number in 335-345 as success.

- [ ] **Step 13.2: Smoke test (Node 22):**

```bash
WP_URL=https://example.com WP_USER=admin WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); print('count:', len([t for t in d['result']['tools']]))"
```

Expected: count is **59** (33 + 26).

- [ ] **Step 13.3: Update README — add new sections under "what works today":**

```markdown
### Comments (5)
- `wp_comments_list` — filter by post/author/status/type
- `wp_comments_get` — single comment with full author details
- `wp_comments_create` — create or reply (parent)
- `wp_comments_update` — moderate (approve/spam/trash) or edit
- `wp_comments_delete` — trash or hard delete

### Users (6)
- `wp_users_list` — search, filter by role, who=authors
- `wp_users_get` — single user
- `wp_users_get_current` — whoami (current Application Password user)
- `wp_users_create` — new user with role
- `wp_users_update` — partial update including role changes
- `wp_users_delete` — permanent delete with content reassignment (MODE=full)

### Discovery (4)
- `wp_get_post_types` — all registered post types (built-in + custom)
- `wp_get_taxonomies` — all taxonomies (built-in + custom), optional type filter
- `wp_get_post_statuses` — available post statuses
- `wp_get_site_capabilities` — single-call summary of types + taxonomies + namespaces + plugin detection

### Custom Post Types — Generic CRUD (5)
- `wp_cpt_list` — list any CPT (WooCommerce products, events, custom)
- `wp_cpt_get`, `wp_cpt_create`, `wp_cpt_update`, `wp_cpt_delete`

### Taxonomies — completeness (6 new in v1.1)
- `wp_taxonomies_get_category` / `_update_category` / `_delete_category`
- `wp_taxonomies_get_tag` / `_update_tag` / `_delete_tag`
```

- [ ] **Step 13.4: Commit + tag:**

```bash
git add README.md
git commit -m "docs: v1.1 with comments, users, discovery, CPT, taxonomies completeness"

git tag -a v1.1.0-rc1 -m "v1.1 release candidate: comments + users + discovery + CPT + taxonomies completeness (26 new tools, 59 total)"
git tag --list
```

---

## Done with Plan 11

At this point you have:
- **59 tools total** (was 33)
- ~337 unit tests passing
- Tag `v1.1.0-rc1`
- 4 new toolset categories registered
