# mcp-wordpress — Plan 7: SEO Provider Abstraction + SEO Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `SEOProvider` abstraction with 4 implementations (Bridge, Yoast, RankMath, Null) and 3 MCP tools: `wp_seo_detect_provider`, `wp_seo_get_meta`, `wp_seo_set_meta`. After this plan, the MCP can read and write SEO meta on any WordPress site, auto-detecting which SEO plugin is available (preferring our companion bridge).

**Architecture:** Strategy pattern. `SEOProvider` interface with `name`, `getMeta(postId)`, `setMeta(postId, meta)`, `capabilities()`, and `detect()` (static-like async check). At server startup, `wp-client.ts` (or a dedicated `seo-provider-factory.ts`) selects a provider based on `SEO_PROVIDER` env var or runtime detection. Tools delegate to the active provider.

**Tech Stack:** Same as prior plans. No new dependencies.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 8 (SEO Provider abstraction).

**Out of scope:**
- AIOSEO, SEOPress providers (v1.5+)
- Schema.org types beyond Article + BreadcrumbList (Plan 8+)
- SEO analysis tools (Plan 8: `wp_seo_analyze_post`, `wp_seo_suggest_internal_links`)
- Hreflang (v1.5+)

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/seo/
│   ├── provider.ts                   # NEW — SEOProvider interface + types
│   ├── bridge-provider.ts            # NEW — uses /wp-json/mcp/v1/seo/*
│   ├── yoast-provider.ts             # NEW — uses Yoast REST extensions
│   ├── rankmath-provider.ts          # NEW — uses Rank Math REST
│   ├── null-provider.ts              # NEW — fallback writes to _mcp_seo_* without rendering
│   └── factory.ts                    # NEW — detection + selection logic
├── src/wp-client.ts                  # MODIFIED — add `seoProvider` field, lazy init
├── src/tools/seo/
│   ├── index.ts                      # NEW — factory function
│   ├── detect-provider.ts            # NEW
│   ├── get-meta.ts                   # NEW
│   └── set-meta.ts                   # NEW
├── src/tools/index.ts                # MODIFIED — register seo toolset
└── tests/unit/
    ├── seo/
    │   ├── factory.test.ts           # NEW — detection logic
    │   ├── bridge-provider.test.ts   # NEW
    │   └── null-provider.test.ts     # NEW
    └── tools/
        ├── seo-detect-provider.test.ts  # NEW
        ├── seo-get-meta.test.ts         # NEW
        └── seo-set-meta.test.ts         # NEW
```

---

## Task 1: SEOProvider interface + types

**Files:**
- Create: `src/seo/provider.ts`

- [ ] **Step 1.1: Implement**

```ts
// src/seo/provider.ts

export type SEOProviderName = 'bridge' | 'yoast' | 'rankmath' | 'null';

export interface SEORobots {
  noindex?: boolean;
  nofollow?: boolean;
  noarchive?: boolean;
  nosnippet?: boolean;
  noimageindex?: boolean;
}

export interface SEOMeta {
  title?: string;
  description?: string;
  og_title?: string;
  og_description?: string;
  og_image?: string;
  og_type?: 'article' | 'website';
  twitter_card?: 'summary' | 'summary_large_image';
  canonical?: string;
  robots?: SEORobots;
  json_ld_article?: Record<string, unknown>;
  focus_keyword?: string;
}

export interface SEOCapabilities {
  supports_json_ld: boolean;
  supports_robots_per_post: boolean;
  supports_canonical_override: boolean;
  supports_breadcrumbs: boolean;
  notes: string[];
}

export interface SEOProvider {
  readonly name: SEOProviderName;
  capabilities(): SEOCapabilities;
  getMeta(postId: number): Promise<SEOMeta>;
  setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta>;
}
```

- [ ] **Step 1.2: Verify type-check**

```bash
npx tsc --noEmit
```

- [ ] **Step 1.3: Commit**

```bash
git add src/seo/provider.ts
git commit -m "feat(seo): SEOProvider interface with SEOMeta and SEOCapabilities types"
```

---

## Task 2: NullProvider + tests

**Files:**
- Create: `src/seo/null-provider.ts`, `tests/unit/seo/null-provider.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/seo/null-provider.test.ts
import { describe, it, expect, vi } from 'vitest';
import { NullProvider } from '../../../src/seo/null-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(stored: Record<string, unknown> = {}): WPClient {
  const meta = { ...stored };
  return {
    request: vi.fn(async (path: string, opts?: { method?: string; body?: { meta?: Record<string, unknown> } }) => {
      if (opts?.method === 'POST') {
        Object.assign(meta, opts.body?.meta ?? {});
        return { id: 1, meta };
      }
      return { id: 1, meta };
    }),
    logger: { warn: vi.fn(), error: vi.fn() },
  } as unknown as WPClient;
}

describe('NullProvider', () => {
  it('reports name=null', () => {
    const p = new NullProvider({} as unknown as WPClient);
    expect(p.name).toBe('null');
  });

  it('capabilities indicate no rendering and include a notes warning', () => {
    const p = new NullProvider({} as unknown as WPClient);
    const c = p.capabilities();
    expect(c.supports_json_ld).toBe(false);
    expect(c.supports_robots_per_post).toBe(false);
    expect(c.notes.join(' ')).toMatch(/no rendering/i);
  });

  it('setMeta writes _mcp_seo_* keys to post meta', async () => {
    const client = mockClient();
    const p = new NullProvider(client);
    await p.setMeta(42, { description: 'A description', og_title: 'OG' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req).toHaveBeenCalledWith(
      '/wp/v2/posts/42',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          meta: expect.objectContaining({
            _mcp_seo_description: 'A description',
            _mcp_seo_og_title: 'OG',
          }),
        }),
      })
    );
  });

  it('getMeta reads _mcp_seo_* keys back into the SEOMeta shape', async () => {
    const client = mockClient({
      _mcp_seo_description: 'D',
      _mcp_seo_og_title: 'T',
      _mcp_seo_focus_keyword: 'kw',
    });
    const p = new NullProvider(client);
    const m = await p.getMeta(42);
    expect(m.description).toBe('D');
    expect(m.og_title).toBe('T');
    expect(m.focus_keyword).toBe('kw');
  });
});
```

- [ ] **Step 2.2: Run, see fail**

- [ ] **Step 2.3: Implement `src/seo/null-provider.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

const META_PREFIX = '_mcp_seo_';

const FIELD_KEYS: Array<keyof SEOMeta> = [
  'title',
  'description',
  'og_title',
  'og_description',
  'og_image',
  'og_type',
  'twitter_card',
  'canonical',
  'focus_keyword',
];

interface WPPostMetaResponse {
  id: number;
  meta?: Record<string, unknown>;
}

export class NullProvider implements SEOProvider {
  readonly name = 'null' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: false,
      supports_canonical_override: false,
      supports_breadcrumbs: false,
      notes: [
        'NullProvider: no SEO plugin (Yoast / RankMath / MCP Bridge) detected. Meta is persisted to post_meta with the _mcp_seo_* prefix but no rendering into <head> happens until the mcp-wordpress-bridge companion plugin is installed.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<WPPostMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const meta = post.meta ?? {};
    const out: SEOMeta = {};
    for (const field of FIELD_KEYS) {
      const value = meta[`${META_PREFIX}${field}`];
      if (typeof value === 'string' && value.length > 0) {
        (out as Record<string, unknown>)[field] = value;
      }
    }
    return out;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      body[`${META_PREFIX}${field}`] = value;
    }
    await this.client.request<WPPostMetaResponse>(`/wp/v2/posts/${postId}`, {
      method: 'POST',
      body: { meta: body },
      cacheInvalidatePrefixes: ['/wp/v2/posts'],
    });
    return this.getMeta(postId);
  }
}
```

- [ ] **Step 2.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/seo/null-provider.ts tests/unit/seo/null-provider.test.ts
git commit -m "feat(seo): NullProvider fallback writes _mcp_seo_* meta without head rendering"
```

---

## Task 3: BridgeProvider + tests

**Files:**
- Create: `src/seo/bridge-provider.ts`, `tests/unit/seo/bridge-provider.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/seo/bridge-provider.test.ts
import { describe, it, expect, vi } from 'vitest';
import { BridgeProvider } from '../../../src/seo/bridge-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(getResult: unknown = { post_id: 1, meta: {} }, postResult: unknown = { post_id: 1, meta: {} }): WPClient {
  return {
    request: vi.fn(async (_path: string, opts?: { method?: string }) =>
      opts?.method === 'POST' ? postResult : getResult
    ),
    logger: { error: vi.fn() },
  } as unknown as WPClient;
}

describe('BridgeProvider', () => {
  it('name=bridge', () => {
    expect(new BridgeProvider(mockClient()).name).toBe('bridge');
  });

  it('capabilities support all features', () => {
    const c = new BridgeProvider(mockClient()).capabilities();
    expect(c.supports_json_ld).toBe(true);
    expect(c.supports_robots_per_post).toBe(true);
    expect(c.supports_canonical_override).toBe(true);
  });

  it('getMeta GETs /wp-json/mcp/v1/seo/{id}', async () => {
    const client = mockClient({
      post_id: 42,
      meta: { description: 'D', og_title: 'T', json_ld_article: { '@type': 'Article' } },
    });
    const p = new BridgeProvider(client);
    const m = await p.getMeta(42);
    expect(m.description).toBe('D');
    expect(m.og_title).toBe('T');
    expect(m.json_ld_article).toEqual({ '@type': 'Article' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/mcp/v1/seo/42');
  });

  it('setMeta POSTs to /wp-json/mcp/v1/seo/{id} with data envelope', async () => {
    const client = mockClient(
      { post_id: 42, meta: {} },
      { post_id: 42, meta: { description: 'New' } }
    );
    const p = new BridgeProvider(client);
    const m = await p.setMeta(42, { description: 'New' });
    expect(m.description).toBe('New');
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/mcp/v1/seo/42');
    expect(req.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: { data: { description: 'New' } },
    });
  });
});
```

- [ ] **Step 3.2: Run, see fail**

- [ ] **Step 3.3: Implement `src/seo/bridge-provider.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

interface BridgeResponse {
  post_id: number;
  meta: SEOMeta;
}

export class BridgeProvider implements SEOProvider {
  readonly name = 'bridge' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: true,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: false,
      notes: ['BridgeProvider: using mcp-wordpress-bridge companion plugin (recommended).'],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const response = await this.client.request<BridgeResponse>(`/mcp/v1/seo/${postId}`);
    return response.meta ?? {};
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const response = await this.client.request<BridgeResponse>(`/mcp/v1/seo/${postId}`, {
      method: 'POST',
      body: { data: meta },
      cacheInvalidatePrefixes: ['/mcp/v1/seo', '/wp/v2/posts'],
    });
    return response.meta ?? {};
  }
}
```

- [ ] **Step 3.4: Run, see green**

Expected: 4 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/seo/bridge-provider.ts tests/unit/seo/bridge-provider.test.ts
git commit -m "feat(seo): BridgeProvider talks to /wp-json/mcp/v1/seo/* (companion plugin)"
```

---

## Task 4: Yoast and RankMath providers (no tests — exercised at integration time)

**Files:**
- Create: `src/seo/yoast-provider.ts`, `src/seo/rankmath-provider.ts`

- [ ] **Step 4.1: Implement `src/seo/yoast-provider.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

interface YoastMetaResponse {
  yoast_head_json?: {
    title?: string;
    description?: string;
    og_title?: string;
    og_description?: string;
    og_image?: Array<{ url: string }>;
    canonical?: string;
    robots?: { index?: string; follow?: string };
    twitter_card?: string;
  };
  meta?: Record<string, unknown>;
}

const YOAST_META_KEYS: Record<keyof SEOMeta, string | null> = {
  title: 'yoast_wpseo_title',
  description: 'yoast_wpseo_metadesc',
  og_title: 'yoast_wpseo_opengraph-title',
  og_description: 'yoast_wpseo_opengraph-description',
  og_image: 'yoast_wpseo_opengraph-image',
  og_type: null,
  twitter_card: null,
  canonical: 'yoast_wpseo_canonical',
  robots: null,
  json_ld_article: null,
  focus_keyword: 'yoast_wpseo_focuskw',
};

export class YoastProvider implements SEOProvider {
  readonly name = 'yoast' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: false,
      supports_canonical_override: true,
      supports_breadcrumbs: true,
      notes: [
        'YoastProvider: limited write support — only meta keys exposed by Yoast for editing via REST are writable. JSON-LD and per-post robots are managed by Yoast directly and not accessible from our tools.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<YoastMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const head = post.yoast_head_json ?? {};
    const meta = (post.meta ?? {}) as Record<string, unknown>;

    const result: SEOMeta = {};
    if (typeof meta.yoast_wpseo_title === 'string') result.title = meta.yoast_wpseo_title;
    else if (head.title) result.title = head.title;
    if (typeof meta.yoast_wpseo_metadesc === 'string') result.description = meta.yoast_wpseo_metadesc;
    else if (head.description) result.description = head.description;
    if (typeof meta['yoast_wpseo_opengraph-title'] === 'string') result.og_title = meta['yoast_wpseo_opengraph-title'] as string;
    else if (head.og_title) result.og_title = head.og_title;
    if (typeof meta['yoast_wpseo_opengraph-description'] === 'string') result.og_description = meta['yoast_wpseo_opengraph-description'] as string;
    else if (head.og_description) result.og_description = head.og_description;
    if (typeof meta['yoast_wpseo_opengraph-image'] === 'string') result.og_image = meta['yoast_wpseo_opengraph-image'] as string;
    else if (head.og_image && head.og_image[0]?.url) result.og_image = head.og_image[0].url;
    if (typeof meta.yoast_wpseo_canonical === 'string') result.canonical = meta.yoast_wpseo_canonical;
    else if (head.canonical) result.canonical = head.canonical;
    if (typeof meta.yoast_wpseo_focuskw === 'string') result.focus_keyword = meta.yoast_wpseo_focuskw;
    return result;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      const yoastKey = YOAST_META_KEYS[field as keyof SEOMeta];
      if (yoastKey) body[yoastKey] = value;
    }
    if (Object.keys(body).length === 0) {
      return this.getMeta(postId);
    }
    await this.client.request<unknown>(`/wp/v2/posts/${postId}`, {
      method: 'POST',
      body: { meta: body },
      cacheInvalidatePrefixes: ['/wp/v2/posts'],
    });
    return this.getMeta(postId);
  }
}
```

- [ ] **Step 4.2: Implement `src/seo/rankmath-provider.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

const RM_META_KEYS: Record<keyof SEOMeta, string | null> = {
  title: 'rank_math_title',
  description: 'rank_math_description',
  og_title: 'rank_math_facebook_title',
  og_description: 'rank_math_facebook_description',
  og_image: 'rank_math_facebook_image',
  og_type: null,
  twitter_card: null,
  canonical: 'rank_math_canonical_url',
  robots: 'rank_math_robots',
  json_ld_article: null,
  focus_keyword: 'rank_math_focus_keyword',
};

interface PostMetaResponse {
  meta?: Record<string, unknown>;
}

export class RankMathProvider implements SEOProvider {
  readonly name = 'rankmath' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: true,
      notes: [
        'RankMathProvider: writes to rank_math_* post meta. JSON-LD schema is managed by Rank Math directly and not accessible via our tools.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<PostMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const meta = (post.meta ?? {}) as Record<string, unknown>;
    const result: SEOMeta = {};
    for (const [field, rmKey] of Object.entries(RM_META_KEYS)) {
      if (!rmKey) continue;
      const value = meta[rmKey];
      if (typeof value === 'string' && value.length > 0) {
        (result as Record<string, unknown>)[field] = value;
      } else if (field === 'robots' && Array.isArray(value)) {
        const robots: Record<string, boolean> = {};
        for (const v of value) {
          if (typeof v === 'string') robots[v] = true;
        }
        result.robots = robots;
      }
    }
    return result;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      const rmKey = RM_META_KEYS[field as keyof SEOMeta];
      if (!rmKey) continue;
      if (field === 'robots' && typeof value === 'object' && value !== null) {
        body[rmKey] = Object.entries(value as Record<string, boolean>)
          .filter(([, on]) => on)
          .map(([flag]) => flag);
      } else {
        body[rmKey] = value;
      }
    }
    if (Object.keys(body).length === 0) {
      return this.getMeta(postId);
    }
    await this.client.request<unknown>(`/wp/v2/posts/${postId}`, {
      method: 'POST',
      body: { meta: body },
      cacheInvalidatePrefixes: ['/wp/v2/posts'],
    });
    return this.getMeta(postId);
  }
}
```

- [ ] **Step 4.3: Type-check + commit**

```bash
npx tsc --noEmit
git add src/seo/yoast-provider.ts src/seo/rankmath-provider.ts
git commit -m "feat(seo): Yoast and RankMath providers reading/writing plugin-specific meta keys"
```

---

## Task 5: SEO provider factory + tests

**Files:**
- Create: `src/seo/factory.ts`, `tests/unit/seo/factory.test.ts`

- [ ] **Step 5.1: Write the failing test**

```ts
// tests/unit/seo/factory.test.ts
import { describe, it, expect, vi } from 'vitest';
import { detectSEOProvider, createSEOProvider } from '../../../src/seo/factory.js';
import type { WPClient } from '../../../src/wp-client.js';
import type { AppConfig } from '../../../src/config.js';

function mockClient(rootResponse: { namespaces?: string[] }): WPClient {
  return {
    request: vi.fn().mockResolvedValue(rootResponse),
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  } as unknown as WPClient;
}

const baseConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  wp: { url: 'https://example.com', user: 'admin', appPassword: 'x' },
  mode: 'safe',
  toolsets: new Set(['system', 'posts', 'pages', 'media', 'taxonomies', 'search', 'seo', 'bulk']),
  rateLimitRps: 10,
  cacheTtlSeconds: 300,
  logLevel: 'info',
  auditLogPath: '/tmp/audit.log',
  seoProvider: 'auto',
  timeoutMs: 30000,
  ...overrides,
});

describe('detectSEOProvider', () => {
  it('prefers bridge when mcp/v1 namespace present', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1', 'yoast/v1'] });
    expect(await detectSEOProvider(client)).toBe('bridge');
  });

  it('falls back to yoast when bridge absent and yoast namespace present', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'yoast/v1'] });
    expect(await detectSEOProvider(client)).toBe('yoast');
  });

  it('falls back to rankmath when bridge and yoast absent', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'rankmath/v1'] });
    expect(await detectSEOProvider(client)).toBe('rankmath');
  });

  it('returns null when no SEO plugin namespace is present', async () => {
    const client = mockClient({ namespaces: ['wp/v2'] });
    expect(await detectSEOProvider(client)).toBe('null');
  });

  it('returns null when probe fails', async () => {
    const client = {
      request: vi.fn().mockRejectedValue(new Error('boom')),
      logger: { warn: vi.fn() },
    } as unknown as WPClient;
    expect(await detectSEOProvider(client)).toBe('null');
  });
});

describe('createSEOProvider', () => {
  it('respects SEO_PROVIDER=bridge override', async () => {
    const client = mockClient({ namespaces: ['wp/v2'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'bridge' }));
    expect(p.name).toBe('bridge');
  });

  it('respects SEO_PROVIDER=null override', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'null' }));
    expect(p.name).toBe('null');
  });

  it('SEO_PROVIDER=auto picks bridge when available', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'auto' }));
    expect(p.name).toBe('bridge');
  });

  it('SEO_PROVIDER=auto picks yoast when bridge absent', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'yoast/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'auto' }));
    expect(p.name).toBe('yoast');
  });
});
```

- [ ] **Step 5.2: Run, see fail**

- [ ] **Step 5.3: Implement `src/seo/factory.ts`**

```ts
import type { WPClient } from '../wp-client.js';
import type { AppConfig } from '../config.js';
import type { SEOProvider, SEOProviderName } from './provider.js';
import { BridgeProvider } from './bridge-provider.js';
import { YoastProvider } from './yoast-provider.js';
import { RankMathProvider } from './rankmath-provider.js';
import { NullProvider } from './null-provider.js';

interface WPRoot {
  namespaces?: string[];
}

export async function detectSEOProvider(client: WPClient): Promise<SEOProviderName> {
  let namespaces: string[] = [];
  try {
    const root = await client.request<WPRoot>('/');
    namespaces = root.namespaces ?? [];
  } catch (err) {
    if (client.logger) {
      client.logger.warn('SEO provider detection probe failed; falling back to null', {
        err: (err as Error).message,
      });
    }
    return 'null';
  }
  if (namespaces.includes('mcp/v1')) return 'bridge';
  if (namespaces.includes('yoast/v1')) return 'yoast';
  if (namespaces.includes('rankmath/v1')) return 'rankmath';
  return 'null';
}

export async function createSEOProvider(client: WPClient, config: AppConfig): Promise<SEOProvider> {
  let name: SEOProviderName;
  if (config.seoProvider === 'auto') {
    name = await detectSEOProvider(client);
  } else {
    name = config.seoProvider;
  }
  switch (name) {
    case 'bridge':
      return new BridgeProvider(client);
    case 'yoast':
      return new YoastProvider(client);
    case 'rankmath':
      return new RankMathProvider(client);
    case 'null':
    default:
      return new NullProvider(client);
  }
}
```

- [ ] **Step 5.4: Run, see green**

Expected: 8 tests pass (5 detect + 3 factory).

- [ ] **Step 5.5: Commit**

```bash
git add src/seo/factory.ts tests/unit/seo/factory.test.ts
git commit -m "feat(seo): provider factory with auto-detection or explicit override"
```

---

## Task 6: Wire SEO provider into WPClient

**Files:**
- Modify: `src/wp-client.ts`

- [ ] **Step 6.1: Add `seoProvider` field and `initSeoProvider()` method**

In `src/wp-client.ts`, near the imports add:

```ts
import type { SEOProvider } from './seo/provider.js';
import { createSEOProvider } from './seo/factory.js';
```

Inside the `WPClient` class, add a private field at the top (after the existing private/readonly fields):

```ts
  private _seoProvider: SEOProvider | undefined;
```

Add a new public method (anywhere in the class — keep it near `request`):

```ts
  async getSeoProvider(): Promise<SEOProvider> {
    if (!this._seoProvider) {
      this._seoProvider = await createSEOProvider(this, this.config);
    }
    return this._seoProvider;
  }
```

- [ ] **Step 6.2: Run all tests + type-check**

```bash
npx tsc --noEmit
npx vitest run
```

Expected: clean type-check. All prior tests still pass plus the new SEO tests (156 + 4 + 4 + 8 = 172). Some prior WPClient tests may need adjustment if they exhaustively typed the class shape — they shouldn't, but if so add the new field to the mocks.

- [ ] **Step 6.3: Commit**

```bash
git add src/wp-client.ts
git commit -m "feat(wp-client): lazy getSeoProvider() returning auto-detected SEOProvider"
```

---

## Task 7: `wp_seo_detect_provider`

**Files:**
- Create: `src/tools/seo/detect-provider.ts`, `tests/unit/tools/seo-detect-provider.test.ts`

- [ ] **Step 7.1: Write the failing test**

```ts
// tests/unit/tools/seo-detect-provider.test.ts
import { describe, it, expect, vi } from 'vitest';
import { seoDetectProviderTool } from '../../../src/tools/seo/detect-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(providerName: 'bridge' | 'yoast' | 'rankmath' | 'null'): WPClient {
  const seoProvider = {
    name: providerName,
    capabilities: () => ({
      supports_json_ld: providerName === 'bridge',
      supports_robots_per_post: providerName !== 'null',
      supports_canonical_override: providerName !== 'null',
      supports_breadcrumbs: providerName === 'yoast' || providerName === 'rankmath',
      notes: [`${providerName} active`],
    }),
    getMeta: vi.fn(),
    setMeta: vi.fn(),
  };
  return {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_detect_provider', () => {
  it('reports the active provider', async () => {
    const client = mockClient('bridge');
    const result = await seoDetectProviderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { provider: string; capabilities: { supports_json_ld: boolean } };
      expect(data.provider).toBe('bridge');
      expect(data.capabilities.supports_json_ld).toBe(true);
    }
  });

  it('reports null when no plugin detected', async () => {
    const client = mockClient('null');
    const result = await seoDetectProviderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { provider: string };
      expect(data.provider).toBe('null');
    }
  });

  it('requires read tier only', async () => {
    const client = mockClient('bridge');
    await seoDetectProviderTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 7.2: Run, see fail**

- [ ] **Step 7.3: Implement `src/tools/seo/detect-provider.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

export function seoDetectProviderTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_detect_provider',
    description:
      'Detect which SEO provider is active for this WordPress site (bridge / yoast / rankmath / null) and report its capabilities. Use this before calling wp_seo_set_meta to know what fields will actually be persisted and rendered.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const provider = await client.getSeoProvider();
      return {
        provider: provider.name,
        capabilities: provider.capabilities(),
      };
    },
  });
}
```

- [ ] **Step 7.4: Run, see green**

Expected: 3 tests pass.

- [ ] **Step 7.5: Commit**

```bash
git add src/tools/seo/detect-provider.ts tests/unit/tools/seo-detect-provider.test.ts
git commit -m "feat(tools/seo): wp_seo_detect_provider reports active provider + capabilities"
```

---

## Task 8: `wp_seo_get_meta`

**Files:**
- Create: `src/tools/seo/get-meta.ts`, `tests/unit/tools/seo-get-meta.test.ts`

- [ ] **Step 8.1: Write the failing test**

```ts
// tests/unit/tools/seo-get-meta.test.ts
import { describe, it, expect, vi } from 'vitest';
import { seoGetMetaTool } from '../../../src/tools/seo/get-meta.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(meta: Record<string, unknown>): WPClient {
  const seoProvider = {
    name: 'bridge',
    capabilities: () => ({
      supports_json_ld: true,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: false,
      notes: [],
    }),
    getMeta: vi.fn().mockResolvedValue(meta),
    setMeta: vi.fn(),
  };
  return {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_get_meta', () => {
  it('returns the meta from the provider', async () => {
    const client = mockClient({ description: 'D', og_title: 'T' });
    const result = await seoGetMetaTool(client).handler({ post_id: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { meta: { description: string; og_title: string }; provider: string };
      expect(data.meta.description).toBe('D');
      expect(data.meta.og_title).toBe('T');
      expect(data.provider).toBe('bridge');
    }
  });

  it('rejects non-integer post_id', async () => {
    const client = mockClient({});
    const result = await seoGetMetaTool(client).handler({ post_id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read tier', async () => {
    const client = mockClient({});
    await seoGetMetaTool(client).handler({ post_id: 42 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 8.2: Run, see fail**

- [ ] **Step 8.3: Implement `src/tools/seo/get-meta.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({ post_id: z.number().int().positive() }).strict();

export function seoGetMetaTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_get_meta',
    description:
      'Read the current SEO meta for a post (title, description, OG, Twitter, canonical, robots, JSON-LD, focus_keyword). The meta is read from whichever SEO provider is active — call wp_seo_detect_provider first to know which one.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const provider = await client.getSeoProvider();
      const meta = await provider.getMeta(input.post_id);
      return {
        post_id: input.post_id,
        provider: provider.name,
        meta,
      };
    },
  });
}
```

- [ ] **Step 8.4: Run, see green**

Expected: 3 tests pass.

- [ ] **Step 8.5: Commit**

```bash
git add src/tools/seo/get-meta.ts tests/unit/tools/seo-get-meta.test.ts
git commit -m "feat(tools/seo): wp_seo_get_meta reads SEO meta via active provider"
```

---

## Task 9: `wp_seo_set_meta`

**Files:**
- Create: `src/tools/seo/set-meta.ts`, `tests/unit/tools/seo-set-meta.test.ts`

- [ ] **Step 9.1: Write the failing test**

```ts
// tests/unit/tools/seo-set-meta.test.ts
import { describe, it, expect, vi } from 'vitest';
import { seoSetMetaTool } from '../../../src/tools/seo/set-meta.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(): { client: WPClient; setMeta: ReturnType<typeof vi.fn> } {
  const setMeta = vi.fn().mockResolvedValue({ description: 'D', og_title: 'T' });
  const seoProvider = {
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
  };
  const client = {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
  return { client, setMeta };
}

describe('wp_seo_set_meta', () => {
  it('writes partial meta via the active provider', async () => {
    const { client, setMeta } = mockClient();
    const result = await seoSetMetaTool(client).handler({
      post_id: 42,
      meta: { description: 'D', og_title: 'T' },
    });
    expect(result.ok).toBe(true);
    expect(setMeta).toHaveBeenCalledWith(42, { description: 'D', og_title: 'T' });
  });

  it('requires write-safe', async () => {
    const { client } = mockClient();
    await seoSetMetaTool(client).handler({ post_id: 42, meta: { description: 'X' } });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits the change', async () => {
    const { client } = mockClient();
    await seoSetMetaTool(client).handler({ post_id: 42, meta: { description: 'X' } });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_seo_set_meta');
  });

  it('rejects empty meta object', async () => {
    const { client } = mockClient();
    const result = await seoSetMetaTool(client).handler({ post_id: 42, meta: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects too-long description', async () => {
    const { client } = mockClient();
    const result = await seoSetMetaTool(client).handler({
      post_id: 42,
      meta: { description: 'x'.repeat(501) },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 9.2: Run, see fail**

- [ ] **Step 9.3: Implement `src/tools/seo/set-meta.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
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
      const updated = await provider.setMeta(input.post_id, input.meta);
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_seo_set_meta',
        mode: client.config.mode,
        params: { post_id: input.post_id, fields: Object.keys(input.meta), provider: provider.name },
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
```

- [ ] **Step 9.4: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 9.5: Commit**

```bash
git add src/tools/seo/set-meta.ts tests/unit/tools/seo-set-meta.test.ts
git commit -m "feat(tools/seo): wp_seo_set_meta writes via active provider with validation"
```

---

## Task 10: SEO toolset registry + central index

**Files:**
- Create: `src/tools/seo/index.ts`
- Modify: `src/tools/index.ts`

- [ ] **Step 10.1: Create `src/tools/seo/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { seoDetectProviderTool } from './detect-provider.js';
import { seoGetMetaTool } from './get-meta.js';
import { seoSetMetaTool } from './set-meta.js';

export function getSeoTools(client: WPClient): ToolDefinition[] {
  return [seoDetectProviderTool(client), seoGetMetaTool(client), seoSetMetaTool(client)];
}
```

- [ ] **Step 10.2: Update `src/tools/index.ts`**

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

  return tools;
}
```

- [ ] **Step 10.3: Full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

All clean. Expected: **156 + 4 + 4 + 8 + 3 + 3 + 5 = 183 tests**.

- [ ] **Step 10.4: Smoke test** (Node 22)

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names)); print([n for n in names if n.startswith('wp_seo')])"
```

Expected: count is `27` (24 + 3 new); the SEO names list is `['wp_seo_detect_provider', 'wp_seo_get_meta', 'wp_seo_set_meta']`.

- [ ] **Step 10.5: Commit**

```bash
git add src/tools/seo/index.ts src/tools/index.ts
git commit -m "feat(tools): register seo toolset (3 tools) in central registry"
```

---

## Task 11: README + tag v0.7.0-seo

**Files:**
- Modify: `README.md`

- [ ] **Step 11.1: Update README**

Change `## v0.5 — what works today` (or whatever the latest version heading is) to `## v0.7 — what works today`, and after the Search section, append:

```markdown

### SEO meta
- `wp_seo_detect_provider` — detect active provider (bridge / yoast / rankmath / null) and its capabilities
- `wp_seo_get_meta` — read SEO meta for a post via the active provider
- `wp_seo_set_meta` — write SEO meta (title, description, OG, Twitter, canonical, robots, JSON-LD, focus_keyword) via the active provider
```

- [ ] **Step 11.2: Final QA**

```bash
npm run lint && npm run type-check && npm test && npm run build
```

All clean. 183 tests passing.

- [ ] **Step 11.3: Commit and tag**

```bash
git add README.md
git commit -m "docs: update README with v0.7 SEO tools and provider abstraction"

git tag -a v0.7.0-seo -m "SEO milestone: provider abstraction + 3 tools (bridge/yoast/rankmath/null)"
git tag --list
```

---

## Done with Plan 7

At this point you have:
- 27 tools total (1 system + 8 posts + 5 pages + 4 media + 5 taxonomies + 1 search + 3 SEO)
- 183 unit tests passing
- 4 SEO providers (Bridge / Yoast / RankMath / Null) with auto-detection
- Tag `v0.7.0-seo`

The MCP can now read and write SEO meta on any WordPress site (with or without our companion plugin). When the companion plugin is installed, you get full rendering (meta description, OG, Twitter, JSON-LD, robots). When Yoast or RankMath is installed, you write to their native meta keys (limited to their REST-exposed fields).

## Roadmap of follow-up plans

- **Plan 8** — Analyzers + `wp_seo_analyze_post` + `wp_seo_suggest_internal_links` (2 tools)
- **Plan 9** — Bulk operations (2 tools): bulk_find_replace + bulk_update_seo
- **Plan 10** — System tools (2 tools): get_site_info + detect_page_builder, CI/CD with semantic-release, v1.0.0 release to npm
