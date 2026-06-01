# mcp-wordpress — Plan 5: Taxonomies + Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the taxonomies toolset (5 tools): `wp_taxonomies_list_categories`, `wp_taxonomies_create_category`, `wp_taxonomies_list_tags`, `wp_taxonomies_create_tag`, `wp_taxonomies_assign_to_post`. Plus search (1 tool): `wp_search_posts`. After this plan the MCP can manage the taxonomy graph and run full-text search.

**Architecture:** Categories and tags share the same shape (term: id, name, slug, description, count) — one `normalizeTerm` helper covers both. The assign tool sets `categories` and `tags` arrays on a post via the existing post update endpoint. Search uses the dedicated `/wp/v2/search` endpoint which returns a different shape than `/wp/v2/posts` (id, title, url, type, subtype).

**Tech Stack:** Same as prior plans. No new dependencies.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` sections 6 (taxonomies, search).

**Out of scope:**
- Custom taxonomies beyond categories/tags (Plan 8+ if needed)
- Bulk assign across many posts (Plan 9 bulk ops)

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/tools/taxonomies/
│   ├── index.ts                       # NEW — taxonomies factory
│   ├── helpers/
│   │   └── normalize.ts               # NEW — normalizeTerm
│   ├── list-categories.ts             # NEW
│   ├── create-category.ts             # NEW
│   ├── list-tags.ts                   # NEW
│   ├── create-tag.ts                  # NEW
│   └── assign-to-post.ts              # NEW
├── src/tools/search/
│   ├── index.ts                       # NEW
│   └── posts.ts                       # NEW — wp_search_posts
├── src/tools/index.ts                 # MODIFIED — register both toolsets
└── tests/unit/tools/
    ├── tax-list-categories.test.ts    # NEW
    ├── tax-create-category.test.ts    # NEW
    ├── tax-list-tags.test.ts          # NEW
    ├── tax-create-tag.test.ts         # NEW
    ├── tax-assign-to-post.test.ts     # NEW
    └── search-posts.test.ts           # NEW
```

---

## Task 1: `normalizeTerm` helper

**Files:**
- Create: `src/tools/taxonomies/helpers/normalize.ts`

- [ ] **Step 1.1: Implement**

```ts
// src/tools/taxonomies/helpers/normalize.ts

export interface WPTerm {
  id: number;
  count: number;
  description: string;
  link: string;
  name: string;
  slug: string;
  taxonomy: string;
  parent?: number;
  meta?: Record<string, unknown>;
}

export interface NormalizedTerm {
  id: number;
  name: string;
  slug: string;
  description: string;
  link: string;
  taxonomy: string;
  post_count: number;
  parent_id: number | null;
}

export function normalizeTerm(t: WPTerm): NormalizedTerm {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    description: t.description,
    link: t.link,
    taxonomy: t.taxonomy,
    post_count: t.count,
    parent_id: t.parent ? t.parent : null,
  };
}
```

- [ ] **Step 1.2: Type-check**

```bash
npx tsc --noEmit
```

- [ ] **Step 1.3: Commit**

```bash
git add src/tools/taxonomies/helpers/normalize.ts
git commit -m "feat(tools/taxonomies): add normalizeTerm helper for categories and tags"
```

---

## Task 2: `wp_taxonomies_list_categories`

**Files:**
- Create: `src/tools/taxonomies/list-categories.ts`, `tests/unit/tools/tax-list-categories.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/tools/tax-list-categories.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { listCategoriesTool } from '../../../src/tools/taxonomies/list-categories.js';

const sample = {
  id: 5,
  count: 12,
  description: 'Tech-related posts',
  link: 'https://example.com/category/tech/',
  name: 'Technology',
  slug: 'tech',
  taxonomy: 'category',
  parent: 0,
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

describe('wp_taxonomies_list_categories', () => {
  it('returns normalized categories', async () => {
    const client = mockClient([sample]);
    const result = await listCategoriesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { categories: Array<{ id: number; name: string; post_count: number }> };
      expect(data.categories).toHaveLength(1);
      expect(data.categories[0]).toMatchObject({ id: 5, name: 'Technology', post_count: 12 });
    }
  });

  it('hits the correct REST endpoint', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories');
  });

  it('forwards parent and hide_empty filters', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({ parent: 5, hide_empty: true });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ parent: 5, hide_empty: true });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
```

- [ ] **Step 2.2: Run, see fail**

- [ ] **Step 2.3: Implement `src/tools/taxonomies/list-categories.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
    hide_empty: z.boolean().optional(),
    per_page: z.number().int().min(1).default(20).transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['name', 'slug', 'count', 'id', 'include']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export function listCategoriesTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_list_categories',
    description:
      'List blog categories with filters: search, parent (for hierarchical children), hide_empty (categories with no posts), ordering. Returns terms with post counts.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.parent !== undefined) query.parent = input.parent;
      if (input.hide_empty !== undefined) query.hide_empty = input.hide_empty;

      const terms = await client.request<WPTerm[]>('/wp/v2/categories', { query });
      return {
        count: terms.length,
        page: input.page,
        per_page: input.per_page,
        categories: terms.map(normalizeTerm),
      };
    },
  });
}
```

- [ ] **Step 2.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/tools/taxonomies/list-categories.ts tests/unit/tools/tax-list-categories.test.ts
git commit -m "feat(tools/taxonomies): wp_taxonomies_list_categories with hierarchy and post counts"
```

---

## Task 3: `wp_taxonomies_create_category`

**Files:**
- Create: `src/tools/taxonomies/create-category.ts`, `tests/unit/tools/tax-create-category.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/tools/tax-create-category.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { createCategoryTool } from '../../../src/tools/taxonomies/create-category.js';

const created = {
  id: 30,
  count: 0,
  description: 'Movies and music',
  link: 'https://example.com/category/entertainment/',
  name: 'Entertainment',
  slug: 'entertainment',
  taxonomy: 'category',
  parent: 0,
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

describe('wp_taxonomies_create_category', () => {
  it('creates a category', async () => {
    const client = mockClient(created);
    const result = await createCategoryTool(client).handler({
      name: 'Entertainment',
      description: 'Movies and music',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ name: 'Entertainment', description: 'Movies and music' });
  });

  it('supports parent for hierarchy', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'Sub', parent: 30 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ name: 'Sub', parent: 30 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('invalidates categories cache', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/categories');
  });

  it('audits create', async () => {
    const client = mockClient(created);
    await createCategoryTool(client).handler({ name: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_taxonomies_create_category');
  });

  it('rejects empty name', async () => {
    const client = mockClient(created);
    const result = await createCategoryTool(client).handler({ name: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 3.2: Run, see fail**

- [ ] **Step 3.3: Implement `src/tools/taxonomies/create-category.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    name: z.string().min(1, 'name cannot be empty').max(200),
    slug: z.string().optional(),
    description: z.string().optional(),
    parent: z.number().int().nonnegative().optional(),
  })
  .strict();

export function createCategoryTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_create_category',
    description:
      'Create a new blog category. Supports hierarchy via parent (category id). The name is required; slug auto-generated from name if omitted.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPTerm>('/wp/v2/categories', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/categories'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_create_category',
        mode: client.config.mode,
        params: { name: input.name, parent: input.parent },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeTerm(created);
    },
  });
}
```

- [ ] **Step 3.4: Run, see green**

Expected: 6 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/tools/taxonomies/create-category.ts tests/unit/tools/tax-create-category.test.ts
git commit -m "feat(tools/taxonomies): wp_taxonomies_create_category with hierarchy support"
```

---

## Task 4: `wp_taxonomies_list_tags`

**Files:**
- Create: `src/tools/taxonomies/list-tags.ts`, `tests/unit/tools/tax-list-tags.test.ts`

- [ ] **Step 4.1: Write the failing test**

```ts
// tests/unit/tools/tax-list-tags.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { listTagsTool } from '../../../src/tools/taxonomies/list-tags.js';

const sample = {
  id: 11,
  count: 4,
  description: '',
  link: 'https://example.com/tag/wordpress/',
  name: 'WordPress',
  slug: 'wordpress',
  taxonomy: 'post_tag',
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

describe('wp_taxonomies_list_tags', () => {
  it('returns normalized tags', async () => {
    const client = mockClient([sample]);
    const result = await listTagsTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { tags: Array<{ id: number; name: string; post_count: number; parent_id: number | null }> };
      expect(data.tags).toHaveLength(1);
      expect(data.tags[0]).toMatchObject({ id: 11, name: 'WordPress', post_count: 4, parent_id: null });
    }
  });

  it('hits /wp/v2/tags', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags');
  });

  it('forwards search and hide_empty', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({ search: 'wp', hide_empty: true });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'wp', hide_empty: true });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
```

- [ ] **Step 4.2: Run, see fail**

- [ ] **Step 4.3: Implement `src/tools/taxonomies/list-tags.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    search: z.string().optional(),
    hide_empty: z.boolean().optional(),
    per_page: z.number().int().min(1).default(20).transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
    orderby: z.enum(['name', 'slug', 'count', 'id', 'include']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();

export function listTagsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_list_tags',
    description:
      'List blog tags. Tags are flat (no hierarchy). Returns terms with post counts. Filter by search text or hide tags with zero posts.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        per_page: input.per_page,
        page: input.page,
        orderby: input.orderby,
        order: input.order,
      };
      if (input.search) query.search = input.search;
      if (input.hide_empty !== undefined) query.hide_empty = input.hide_empty;

      const terms = await client.request<WPTerm[]>('/wp/v2/tags', { query });
      return {
        count: terms.length,
        page: input.page,
        per_page: input.per_page,
        tags: terms.map(normalizeTerm),
      };
    },
  });
}
```

- [ ] **Step 4.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 4.5: Commit**

```bash
git add src/tools/taxonomies/list-tags.ts tests/unit/tools/tax-list-tags.test.ts
git commit -m "feat(tools/taxonomies): wp_taxonomies_list_tags with post counts"
```

---

## Task 5: `wp_taxonomies_create_tag`

**Files:**
- Create: `src/tools/taxonomies/create-tag.ts`, `tests/unit/tools/tax-create-tag.test.ts`

- [ ] **Step 5.1: Write the failing test**

```ts
// tests/unit/tools/tax-create-tag.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { createTagTool } from '../../../src/tools/taxonomies/create-tag.js';

const created = {
  id: 22,
  count: 0,
  description: '',
  link: 'https://example.com/tag/seo/',
  name: 'SEO',
  slug: 'seo',
  taxonomy: 'post_tag',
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

describe('wp_taxonomies_create_tag', () => {
  it('creates a tag', async () => {
    const client = mockClient(created);
    const result = await createTagTool(client).handler({ name: 'SEO' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ name: 'SEO' });
  });

  it('requires write-safe', async () => {
    const client = mockClient(created);
    await createTagTool(client).handler({ name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('invalidates tags cache', async () => {
    const client = mockClient(created);
    await createTagTool(client).handler({ name: 'X' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/tags');
  });

  it('audits create', async () => {
    const client = mockClient(created);
    await createTagTool(client).handler({ name: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_taxonomies_create_tag');
  });

  it('rejects empty name', async () => {
    const client = mockClient(created);
    const result = await createTagTool(client).handler({ name: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 5.2: Run, see fail**

- [ ] **Step 5.3: Implement `src/tools/taxonomies/create-tag.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeTerm, type WPTerm } from './helpers/normalize.js';

const inputSchema = z
  .object({
    name: z.string().min(1, 'name cannot be empty').max(200),
    slug: z.string().optional(),
    description: z.string().optional(),
  })
  .strict();

export function createTagTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_create_tag',
    description:
      'Create a new blog tag. Tags are flat (no parent). The name is required; slug auto-generated from name if omitted.',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const created = await client.request<WPTerm>('/wp/v2/tags', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/tags'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_create_tag',
        mode: client.config.mode,
        params: { name: input.name },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizeTerm(created);
    },
  });
}
```

- [ ] **Step 5.4: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 5.5: Commit**

```bash
git add src/tools/taxonomies/create-tag.ts tests/unit/tools/tax-create-tag.test.ts
git commit -m "feat(tools/taxonomies): wp_taxonomies_create_tag"
```

---

## Task 6: `wp_taxonomies_assign_to_post`

**Files:**
- Create: `src/tools/taxonomies/assign-to-post.ts`, `tests/unit/tools/tax-assign-to-post.test.ts`

- [ ] **Step 6.1: Write the failing test**

```ts
// tests/unit/tools/tax-assign-to-post.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { assignToPostTool } from '../../../src/tools/taxonomies/assign-to-post.js';

const updated = {
  id: 200,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'post',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=200',
  title: { rendered: 'Post' },
  excerpt: { rendered: '' },
  content: { rendered: '', protected: false },
  author: 1,
  featured_media: 0,
  categories: [1, 2],
  tags: [3, 4],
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

describe('wp_taxonomies_assign_to_post', () => {
  it('assigns categories and tags to a post', async () => {
    const client = mockClient(updated);
    const result = await assignToPostTool(client).handler({
      post_id: 200,
      category_ids: [1, 2],
      tag_ids: [3, 4],
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts/200');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ categories: [1, 2], tags: [3, 4] });
  });

  it('supports categories only', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ categories: [1] });
  });

  it('supports tags only', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, tag_ids: [5] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ tags: [5] });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('invalidates posts cache', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/posts');
  });

  it('audits assign', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_taxonomies_assign_to_post');
  });

  it('rejects when neither category_ids nor tag_ids provided', async () => {
    const client = mockClient(updated);
    const result = await assignToPostTool(client).handler({ post_id: 200 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 6.2: Run, see fail**

- [ ] **Step 6.3: Implement `src/tools/taxonomies/assign-to-post.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_id: z.number().int().positive(),
    category_ids: z.array(z.number().int().positive()).optional(),
    tag_ids: z.array(z.number().int().positive()).optional(),
  })
  .strict()
  .refine((v) => v.category_ids !== undefined || v.tag_ids !== undefined, {
    message: 'Provide category_ids or tag_ids (at least one)',
  });

interface WPPostResponse {
  id: number;
  categories?: number[];
  tags?: number[];
}

export function assignToPostTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_assign_to_post',
    description:
      'Replace the categories and/or tags of a post. The arrays REPLACE existing taxonomies (use wp_posts_get first if you want to preserve existing terms and add to them).',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const body: Record<string, unknown> = {};
      if (input.category_ids !== undefined) body.categories = input.category_ids;
      if (input.tag_ids !== undefined) body.tags = input.tag_ids;

      const startedAt = Date.now();
      const updated = await client.request<WPPostResponse>(`/wp/v2/posts/${input.post_id}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_assign_to_post',
        mode: client.config.mode,
        params: { post_id: input.post_id, fields: Object.keys(body) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return {
        post_id: updated.id,
        category_ids: updated.categories ?? [],
        tag_ids: updated.tags ?? [],
      };
    },
  });
}
```

- [ ] **Step 6.4: Run, see green**

Expected: 7 tests pass.

- [ ] **Step 6.5: Commit**

```bash
git add src/tools/taxonomies/assign-to-post.ts tests/unit/tools/tax-assign-to-post.test.ts
git commit -m "feat(tools/taxonomies): wp_taxonomies_assign_to_post replaces post taxonomies"
```

---

## Task 7: Taxonomies factory

**Files:**
- Create: `src/tools/taxonomies/index.ts`

- [ ] **Step 7.1: Implement**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { listCategoriesTool } from './list-categories.js';
import { createCategoryTool } from './create-category.js';
import { listTagsTool } from './list-tags.js';
import { createTagTool } from './create-tag.js';
import { assignToPostTool } from './assign-to-post.js';

export function getTaxonomiesTools(client: WPClient): ToolDefinition[] {
  return [
    listCategoriesTool(client),
    createCategoryTool(client),
    listTagsTool(client),
    createTagTool(client),
    assignToPostTool(client),
  ];
}
```

- [ ] **Step 7.2: Type-check + commit**

```bash
npx tsc --noEmit
git add src/tools/taxonomies/index.ts
git commit -m "feat(tools/taxonomies): taxonomies toolset factory"
```

---

## Task 8: `wp_search_posts`

**Files:**
- Create: `src/tools/search/posts.ts`, `tests/unit/tools/search-posts.test.ts`

- [ ] **Step 8.1: Write the failing test**

```ts
// tests/unit/tools/search-posts.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { searchPostsTool } from '../../../src/tools/search/posts.js';

const sampleHits = [
  { id: 100, title: 'Hello', url: 'https://example.com/?p=100', type: 'post', subtype: 'post' },
  { id: 101, title: 'About', url: 'https://example.com/about/', type: 'post', subtype: 'page' },
];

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

describe('wp_search_posts', () => {
  it('returns hits with id/title/url/type', async () => {
    const client = mockClient(sampleHits);
    const result = await searchPostsTool(client).handler({ query: 'hello' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { hits: Array<{ id: number; title: string }>; count: number };
      expect(data.count).toBe(2);
      expect(data.hits[0]).toMatchObject({ id: 100, title: 'Hello' });
    }
  });

  it('forwards search query and type filter', async () => {
    const client = mockClient([]);
    await searchPostsTool(client).handler({ query: 'foo', type: 'post' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/search');
    expect(call[1].query).toMatchObject({ search: 'foo', type: 'post' });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await searchPostsTool(client).handler({ query: 'x', per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });

  it('rejects empty query', async () => {
    const client = mockClient([]);
    const result = await searchPostsTool(client).handler({ query: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 8.2: Run, see fail**

- [ ] **Step 8.3: Implement `src/tools/search/posts.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    query: z.string().min(1, 'query cannot be empty'),
    type: z.enum(['post', 'term', 'post-format']).optional(),
    subtype: z.string().optional(),
    per_page: z.number().int().min(1).default(10).transform((v) => Math.min(v, 100)),
    page: z.number().int().min(1).default(1),
  })
  .strict();

interface SearchHit {
  id: number;
  title: string;
  url: string;
  type: string;
  subtype: string;
}

export function searchPostsTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_search_posts',
    description:
      'Full-text search across posts, pages, custom post types, and terms via the WP /wp/v2/search endpoint. Returns a lightweight result shape (id, title, url, type, subtype). Filter by type=post (default search target) or type=term (taxonomies). For richer content fetch the hit by id via wp_posts_get / wp_pages_get.',
    toolset: 'search',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const query: Record<string, string | number | boolean | undefined> = {
        search: input.query,
        per_page: input.per_page,
        page: input.page,
      };
      if (input.type) query.type = input.type;
      if (input.subtype) query.subtype = input.subtype;

      const hits = await client.request<SearchHit[]>('/wp/v2/search', { query });
      return {
        count: hits.length,
        page: input.page,
        per_page: input.per_page,
        hits: hits.map((h) => ({
          id: h.id,
          title: h.title,
          url: h.url,
          type: h.type,
          subtype: h.subtype,
        })),
      };
    },
  });
}
```

- [ ] **Step 8.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 8.5: Commit**

```bash
git add src/tools/search/posts.ts tests/unit/tools/search-posts.test.ts
git commit -m "feat(tools/search): wp_search_posts full-text search across posts and terms"
```

---

## Task 9: Search factory + register both toolsets

**Files:**
- Create: `src/tools/search/index.ts`
- Modify: `src/tools/index.ts`

- [ ] **Step 9.1: Create `src/tools/search/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { searchPostsTool } from './posts.js';

export function getSearchTools(client: WPClient): ToolDefinition[] {
  return [searchPostsTool(client)];
}
```

- [ ] **Step 9.2: Update `src/tools/index.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';
import { getPagesTools } from './pages/index.js';
import { getMediaTools } from './media/index.js';
import { getTaxonomiesTools } from './taxonomies/index.js';
import { getSearchTools } from './search/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));
  if (allowed.has('pages')) tools.push(...getPagesTools(client));
  if (allowed.has('media')) tools.push(...getMediaTools(client));
  if (allowed.has('taxonomies')) tools.push(...getTaxonomiesTools(client));
  if (allowed.has('search')) tools.push(...getSearchTools(client));

  return tools;
}
```

- [ ] **Step 9.3: Full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

All clean. Expected: **126 + 4+6+4+5+7+4 = 156 tests**.

- [ ] **Step 9.4: Smoke test** (Node 22)

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names))"
```

Expected: `count: 24` (18 from Plan 4 + 5 taxonomies + 1 search).

- [ ] **Step 9.5: Commit**

```bash
git add src/tools/search/index.ts src/tools/index.ts
git commit -m "feat(tools): register taxonomies (5) and search (1) toolsets"
```

---

## Task 10: Update README and tag v0.5.0-taxonomies-search

**Files:**
- Modify: `README.md`

- [ ] **Step 10.1: Update**

In `README.md`, change `## v0.4 — what works today` to `## v0.5 — what works today`, and append after the Media section:

```markdown

### Taxonomies
- `wp_taxonomies_list_categories` — list with search, parent (hierarchy), hide_empty, ordering
- `wp_taxonomies_create_category` — create with optional parent
- `wp_taxonomies_list_tags` — list flat tags with post counts
- `wp_taxonomies_create_tag` — create a tag
- `wp_taxonomies_assign_to_post` — replace categories and/or tags on a post

### Search
- `wp_search_posts` — full-text search via `/wp/v2/search` across posts, pages, CPTs, and terms
```

- [ ] **Step 10.2: Final QA**

```bash
npm run lint && npm run type-check && npm test && npm run build
```

All clean.

- [ ] **Step 10.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: update README with v0.5 taxonomies and search tools"

git tag -a v0.5.0-taxonomies-search -m "Taxonomies + search milestone (6 tools)"
git tag --list
```

---

## Done with Plan 5

At this point you have:
- 24 tools total (1 system + 8 posts + 5 pages + 4 media + 5 taxonomies + 1 search)
- 156 unit tests passing
- Tag `v0.5.0-taxonomies-search`

## Roadmap of follow-up plans

- **Plan 6** — Companion PHP plugin (REST + head injection)
- **Plan 7** — SEO Provider abstraction + `wp_seo_*` (3 tools)
- **Plan 8** — Analyzers + `wp_seo_analyze_post` + `wp_seo_suggest_internal_links` (2 tools)
- **Plan 9** — Bulk operations (2 tools)
- **Plan 10** — System tools (`wp_get_site_info`, `wp_detect_page_builder`) + CI/CD + v1.0 release
