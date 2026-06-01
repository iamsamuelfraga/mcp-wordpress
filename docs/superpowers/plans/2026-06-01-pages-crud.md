# mcp-wordpress — Plan 3: Pages CRUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the full pages toolset (5 tools): `wp_pages_list`, `wp_pages_get`, `wp_pages_create`, `wp_pages_update`, `wp_pages_delete`. Pages are similar to posts but have a hierarchy (parent) and `menu_order`, and no taxonomies/format/sticky. After this plan, the MCP can manage pages end-to-end.

**Architecture:** Pages share most of the post tooling — same WPClient, same defineTool factory, same audit log pattern, same mode tier system. The REST endpoint is `/wp/v2/pages`. We add a `normalizePage` helper distinct from `normalizePost` because the page shape diverges in two fields (no categories/tags, plus `parent` and `menu_order`).

**Tech Stack:** Same as Plans 1–2. No new dependencies.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 6 (pages category).

**Out of scope:**
- ACF custom fields on pages (Plan 5+)
- Block editor / Gutenberg block helpers (Plan 6+)
- FSE template editing (v2)

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/tools/pages/
│   ├── index.ts                      # NEW — pages factory
│   ├── helpers/
│   │   └── normalize.ts              # NEW — normalizePage
│   ├── list.ts                       # NEW
│   ├── get.ts                        # NEW
│   ├── create.ts                     # NEW
│   ├── update.ts                     # NEW
│   └── delete.ts                     # NEW
├── src/tools/index.ts                # MODIFIED — register pages toolset
└── tests/unit/tools/
    ├── pages-list.test.ts            # NEW
    ├── pages-get.test.ts             # NEW
    ├── pages-create.test.ts          # NEW
    ├── pages-update.test.ts          # NEW
    └── pages-delete.test.ts          # NEW
```

---

## Task 1: `normalizePage` helper

**Files:**
- Create: `src/tools/pages/helpers/normalize.ts`

- [ ] **Step 1.1: Create the helper**

```ts
// src/tools/pages/helpers/normalize.ts

export interface WPPage {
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
  parent: number;
  menu_order: number;
  meta?: Record<string, unknown>;
  template?: string;
}

export interface NormalizedPage {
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
  featured_media_id: number | null;
  parent_id: number | null;
  menu_order: number;
  template: string;
}

export function normalizePage(page: WPPage, opts: { includeContent?: boolean } = {}): NormalizedPage {
  return {
    id: page.id,
    date: page.date,
    modified: page.modified,
    slug: page.slug,
    status: page.status,
    link: page.link,
    title: page.title?.rendered ?? '',
    excerpt: page.excerpt?.rendered ?? '',
    content: opts.includeContent ? (page.content?.rendered ?? '') : null,
    author_id: page.author,
    featured_media_id: page.featured_media || null,
    parent_id: page.parent || null,
    menu_order: page.menu_order ?? 0,
    template: page.template ?? '',
  };
}
```

- [ ] **Step 1.2: Verify type-check**

Run: `npx tsc --noEmit`
Expected: clean (the file isn't yet imported anywhere, but type-check should pass).

- [ ] **Step 1.3: Commit**

```bash
git add src/tools/pages/helpers/normalize.ts
git commit -m "feat(tools/pages): add normalizePage helper for page-specific shape"
```

---

## Task 2: `wp_pages_list`

**Files:**
- Create: `src/tools/pages/list.ts`, `tests/unit/tools/pages-list.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/tools/pages-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesListTool } from '../../../src/tools/pages/list.js';

const samplePage = {
  id: 5,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'about',
  status: 'publish',
  type: 'page',
  link: 'https://example.com/about/',
  title: { rendered: 'About' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>About us</p>', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 1,
  template: '',
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_pages_list', () => {
  it('returns normalized pages', async () => {
    const client = mockClient([samplePage]);
    const result = await pagesListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { pages: Array<{ id: number; title: string; parent_id: number | null }> };
      expect(data.pages).toHaveLength(1);
      expect(data.pages[0]).toMatchObject({ id: 5, title: 'About', parent_id: null });
    }
  });

  it('forwards parent filter', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({ parent: 5 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages');
    expect(call[1].query).toMatchObject({ parent: 5 });
  });

  it('orders by menu_order by default', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ orderby: 'menu_order', order: 'asc' });
  });

  it('rejects invalid status', async () => {
    const client = mockClient([]);
    const result = await pagesListTool(client).handler({ status: 'bogus' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
```

- [ ] **Step 2.2: Run, see fail**

```bash
npx vitest run tests/unit/tools/pages-list.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 2.3: Implement `src/tools/pages/list.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    status: z.enum(['publish', 'future', 'draft', 'pending', 'private', 'any']).default('publish'),
    per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    search: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
    author: z.number().int().positive().optional(),
    orderby: z.enum(['menu_order', 'date', 'modified', 'title', 'id', 'relevance']).default('menu_order'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export function pagesListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_list',
    description:
      'List pages with filters. Pages support a hierarchy via parent (use parent=N to list direct children of page N, parent=0 for top-level). Default orders by menu_order ascending — the typical navigation order.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        status: input.status,
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.author) query.author = input.author;

      const pages = await client.request<WPPage[]>('/wp/v2/pages', { query });
      return {
        count: pages.length,
        page: input.page,
        per_page: input.per_page,
        pages: pages.map((p) => normalizePage(p)),
      };
    },
  });
}
```

- [ ] **Step 2.4: Run tests, see green**

Expected: 5 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/tools/pages/list.ts tests/unit/tools/pages-list.test.ts
git commit -m "feat(tools/pages): wp_pages_list with parent hierarchy and menu_order"
```

---

## Task 3: `wp_pages_get`

**Files:**
- Create: `src/tools/pages/get.ts`, `tests/unit/tools/pages-get.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/tools/pages-get.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesGetTool } from '../../../src/tools/pages/get.js';

const samplePage = {
  id: 10,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'contact',
  status: 'publish',
  type: 'page',
  link: 'https://example.com/contact/',
  title: { rendered: 'Contact', raw: 'Contact' },
  content: { rendered: '<p>Reach us</p>', raw: '<p>Reach us</p>', protected: false },
  excerpt: { rendered: '', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 2,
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

interface RequestCall {
  0: string;
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_pages_get', () => {
  it('returns normalized page with content', async () => {
    const client = mockClient(samplePage);
    const result = await pagesGetTool(client).handler({ id: 10 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; title: string; content: string };
      expect(data.id).toBe(10);
      expect(data.title).toBe('Contact');
      expect(data.content).toContain('<p>Reach us</p>');
    }
  });

  it('calls REST with context=edit by default', async () => {
    const client = mockClient(samplePage);
    await pagesGetTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages/10');
    expect(call[1].query).toMatchObject({ context: 'edit' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(samplePage);
    const result = await pagesGetTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('propagates not_found when WP returns 404', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no page', {}, 404));
    const result = await pagesGetTool(client).handler({ id: 999 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('not_found');
  });
});
```

- [ ] **Step 3.2: Run, see fail**

- [ ] **Step 3.3: Implement `src/tools/pages/get.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    context: z.enum(['view', 'edit', 'embed']).default('edit'),
  })
  .strict();

export function pagesGetTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_get',
    description:
      'Fetch a single page by ID with full content. Use context=edit (default) for raw fields, context=view for the public rendered version only.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const page = await client.request<WPPage>(`/wp/v2/pages/${input.id}`, {
        query: { context: input.context },
      });
      return normalizePage(page, { includeContent: true });
    },
  });
}
```

- [ ] **Step 3.4: Run tests, see green**

Expected: 4 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/tools/pages/get.ts tests/unit/tools/pages-get.test.ts
git commit -m "feat(tools/pages): wp_pages_get with content rendering"
```

---

## Task 4: `wp_pages_create`

**Files:**
- Create: `src/tools/pages/create.ts`, `tests/unit/tools/pages-create.test.ts`

- [ ] **Step 4.1: Write the failing test**

```ts
// tests/unit/tools/pages-create.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesCreateTool } from '../../../src/tools/pages/create.js';

const createdSample = {
  id: 200,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'new-page',
  status: 'draft',
  type: 'page',
  link: 'https://example.com/?page_id=200',
  title: { rendered: 'New Page' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 0,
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

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown>; cacheInvalidatePrefixes?: string[] };
}

describe('wp_pages_create', () => {
  it('creates a draft page by default', async () => {
    const client = mockClient(createdSample);
    const result = await pagesCreateTool(client).handler({
      title: 'New Page',
      content: '<p>Hi</p>',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ status: 'draft', title: 'New Page' });
  });

  it('supports parent and menu_order', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({
      title: 'Sub',
      content: 'Sub content',
      parent: 10,
      menu_order: 3,
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ parent: 10, menu_order: 3 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status=publish', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y', status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    const calls = (modeGuard.require.mock.calls as unknown as Array<[string]>).map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('invalidates pages list cache', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/pages');
  });

  it('audits create', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'New Page', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_pages_create');
  });

  it('rejects empty title', async () => {
    const client = mockClient(createdSample);
    const result = await pagesCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 4.2: Run, see fail**

- [ ] **Step 4.3: Implement `src/tools/pages/create.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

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
    parent: z.number().int().nonnegative().optional(),
    menu_order: z.number().int().optional(),
    template: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();

export function pagesCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_create',
    description:
      'Create a new page. Default status="draft" (safe). Supports hierarchy via parent (page id) and ordering via menu_order. Publish/future/private require publish tier.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const startedAt = Date.now();
      const created = await client.request<WPPage>('/wp/v2/pages', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_create',
        mode: client.config.mode,
        params: { title: input.title, status: input.status, parent: input.parent },
        result: { ok: true, data: { id: created.id, status: created.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePage(created, { includeContent: true });
    },
  });
}
```

- [ ] **Step 4.4: Run tests, see green**

Expected: 7 tests pass.

- [ ] **Step 4.5: Commit**

```bash
git add src/tools/pages/create.ts tests/unit/tools/pages-create.test.ts
git commit -m "feat(tools/pages): wp_pages_create with hierarchy and mode tier enforcement"
```

---

## Task 5: `wp_pages_update`

**Files:**
- Create: `src/tools/pages/update.ts`, `tests/unit/tools/pages-update.test.ts`

- [ ] **Step 5.1: Write the failing test**

```ts
// tests/unit/tools/pages-update.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesUpdateTool } from '../../../src/tools/pages/update.js';

const updatedSample = {
  id: 30,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'updated',
  status: 'draft',
  type: 'page',
  link: 'https://example.com/?page_id=30',
  title: { rendered: 'Updated Title' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Updated</p>', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 0,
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

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown> };
}

describe('wp_pages_update', () => {
  it('partial update: only title', async () => {
    const client = mockClient(updatedSample);
    const result = await pagesUpdateTool(client).handler({ id: 30, title: 'Updated Title' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages/30');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ title: 'Updated Title' });
  });

  it('supports updating parent (re-parenting)', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, parent: 99 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ parent: 99 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status changes to publish', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    const calls = (modeGuard.require.mock.calls as unknown as Array<[string]>).map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('audits update', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_pages_update');
  });

  it('rejects when no updatable field is provided', async () => {
    const client = mockClient(updatedSample);
    const result = await pagesUpdateTool(client).handler({ id: 30 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 5.2: Run, see fail**

- [ ] **Step 5.3: Implement `src/tools/pages/update.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePage, type WPPage } from './helpers/normalize.js';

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
    parent: z.number().int().nonnegative().optional(),
    menu_order: z.number().int().optional(),
    template: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict()
  .refine(
    (v) => Object.keys(v).filter((k) => k !== 'id').length > 0,
    { message: 'at least one updatable field is required besides id' }
  );

export function pagesUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_update',
    description:
      'Partially update an existing page by id. Only provided fields are changed. Status transitions to publish/future/private require the publish tier. Use parent to re-parent the page in the hierarchy.',
    toolset: 'pages',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPPage>(`/wp/v2/pages/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePage(updated, { includeContent: true });
    },
  });
}
```

- [ ] **Step 5.4: Run tests, see green**

Expected: 6 tests pass.

- [ ] **Step 5.5: Commit**

```bash
git add src/tools/pages/update.ts tests/unit/tools/pages-update.test.ts
git commit -m "feat(tools/pages): wp_pages_update partial update with re-parenting"
```

---

## Task 6: `wp_pages_delete`

**Files:**
- Create: `src/tools/pages/delete.ts`, `tests/unit/tools/pages-delete.test.ts`

- [ ] **Step 6.1: Write the failing test**

```ts
// tests/unit/tools/pages-delete.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesDeleteTool } from '../../../src/tools/pages/delete.js';

function mockClient(result: unknown = { deleted: false, id: 99 }): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; query: Record<string, string | number | boolean | undefined> };
}

describe('wp_pages_delete', () => {
  it('soft delete (to trash) by default', async () => {
    const client = mockClient();
    const result = await pagesDeleteTool(client).handler({ id: 50 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages/50');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('requires delete-trash tier by default', async () => {
    const client = mockClient();
    await pagesDeleteTool(client).handler({ id: 50 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('delete-trash');
  });

  it('force=true requires hard-delete tier and confirm token', async () => {
    const client = mockClient();
    await pagesDeleteTool(client).handler({ id: 50, force: true, confirm: 'DELETE_PERMANENTLY_50' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ force: true });
  });

  it('force=true without correct confirm errors confirm_required', async () => {
    const client = mockClient();
    const result = await pagesDeleteTool(client).handler({ id: 50, force: true, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits delete', async () => {
    const client = mockClient();
    await pagesDeleteTool(client).handler({ id: 50 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_pages_delete');
  });
});
```

- [ ] **Step 6.2: Run, see fail**

- [ ] **Step 6.3: Implement `src/tools/pages/delete.ts`**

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

export function pagesDeleteTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_pages_delete',
    description:
      'Delete a page. Default sends it to the trash (recoverable). Pass force=true with confirm="DELETE_PERMANENTLY_<id>" to permanently delete (requires MODE=full). Deleting a parent page with children: WP behavior is to orphan children (their parent becomes 0); the MCP does not auto-cascade.',
    toolset: 'pages',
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
      const result = await client.request<unknown>(`/wp/v2/pages/${input.id}`, {
        method: 'DELETE',
        query: { force: input.force },
        cacheInvalidatePrefixes: ['/wp/v2/pages'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_pages_delete',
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

- [ ] **Step 6.4: Run tests, see green**

Expected: 5 tests pass.

- [ ] **Step 6.5: Commit**

```bash
git add src/tools/pages/delete.ts tests/unit/tools/pages-delete.test.ts
git commit -m "feat(tools/pages): wp_pages_delete with trash default and force+confirm for hard delete"
```

---

## Task 7: Pages toolset index

**Files:**
- Create: `src/tools/pages/index.ts`

- [ ] **Step 7.1: Implement the factory**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { pagesListTool } from './list.js';
import { pagesGetTool } from './get.js';
import { pagesCreateTool } from './create.js';
import { pagesUpdateTool } from './update.js';
import { pagesDeleteTool } from './delete.js';

export function getPagesTools(client: WPClient): ToolDefinition[] {
  return [
    pagesListTool(client),
    pagesGetTool(client),
    pagesCreateTool(client),
    pagesUpdateTool(client),
    pagesDeleteTool(client),
  ];
}
```

- [ ] **Step 7.2: Type-check**

Run: `npx tsc --noEmit`
Expected: clean.

- [ ] **Step 7.3: Commit**

```bash
git add src/tools/pages/index.ts
git commit -m "feat(tools/pages): pages toolset factory"
```

---

## Task 8: Register pages toolset in central index

**Files:**
- Modify: `src/tools/index.ts`

- [ ] **Step 8.1: Update the central registry**

Replace the contents of `src/tools/index.ts` with:

```ts
import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';
import { getPagesTools } from './pages/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));
  if (allowed.has('pages')) tools.push(...getPagesTools(client));

  return tools;
}
```

- [ ] **Step 8.2: Run full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

All clean. Tests expected: 77 (from Plan 2) + 5 + 4 + 7 + 6 + 5 = 104 total.

- [ ] **Step 8.3: Smoke test the live server lists pages tools**

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names)); print(names)"
```

Expected: count is 14 (1 system + 8 posts + 5 pages). The list contains all `wp_pages_*` tools alongside the existing system + posts tools.

(This step requires Node ≥22 for native fetch in WPClient. The `tools/list` JSON-RPC call does NOT actually call fetch — it just enumerates registered tools — so it should work on Node 20 too. If the live test fails for any other reason, the unit suite already proves correctness; document and move on.)

- [ ] **Step 8.4: Commit**

```bash
git add src/tools/index.ts
git commit -m "feat(tools): register pages toolset in central registry"
```

---

## Task 9: Update README and tag v0.3.0-pages

**Files:**
- Modify: `README.md`

- [ ] **Step 9.1: Add pages section to "what works today"**

Find this block in `README.md`:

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

Change the heading from `## v0.2 — what works today` to `## v0.3 — what works today` and append:

```markdown

### Pages (full CRUD)
- `wp_pages_list` — list with filters (parent for hierarchy, status, search, author, ordering)
- `wp_pages_get` — fetch a single page by id with full content
- `wp_pages_create` — create with hierarchy (parent) and ordering (menu_order)
- `wp_pages_update` — partial update including re-parenting
- `wp_pages_delete` — to trash by default; force+confirm for hard delete
```

- [ ] **Step 9.2: Final QA gate**

```bash
npm run lint
npm run type-check
npm test
npm run build
```

All clean.

- [ ] **Step 9.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: update README with v0.3 pages CRUD tools"

git tag -a v0.3.0-pages -m "Pages milestone: full CRUD with hierarchy (5 tools)"
git tag --list
```

---

## Done with Plan 3

At this point you have:
- 14 tools total (1 system + 8 posts + 5 pages)
- 104 unit tests passing
- Tag `v0.3.0-pages`
- Pages with hierarchy and ordering fully manageable

## Roadmap of follow-up plans

- **Plan 4** — media (4 tools): list, upload (URL or base64), set_alt_text, delete
- **Plan 5** — taxonomies (5 tools): list_cats, create_cat, list_tags, create_tag, assign_to_post
- **Plan 6** — search (1 tool): wp_search_posts (full-text via `/wp/v2/search`)
- **Plan 7** — Companion PHP plugin (REST endpoints + head injection)
- **Plan 8** — SEO Provider abstraction + `wp_seo_*` tools
- **Plan 9** — Analyzers + analysis tools
- **Plan 10** — Bulk operations
- **Plan 11** — System tools + CI/CD + v1.0 release
