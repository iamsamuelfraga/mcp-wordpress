# mcp-wordpress — Plan 10: System Tools + CI/CD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the last 2 read tools (`wp_get_site_info`, `wp_detect_page_builder`) and set up the full release pipeline (semantic-release + GitHub Actions). After this plan, the project is ready to ship publicly. The v1.0.0 tag is intentionally deferred until Plan 8 (analyzers) completes the toolset; this plan closes at `v0.9.0-system`.

**Architecture:** Two simple read-only tools added to the `system` toolset. Then a release pipeline: `.releaserc.json` configures semantic-release; `.github/workflows/ci.yml` runs lint+type-check+tests on every PR; `.github/workflows/release.yml` runs semantic-release on push to `main` to bump version, generate CHANGELOG, tag, publish to npm, and create a GitHub Release. The companion plugin gets a parallel release workflow that builds the `.zip` artifact.

**Tech Stack:** Same TS stack. Adds `semantic-release` + its plugins as dev dependencies (matching `mcp-pipedrive` setup).

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` sections 6 (system) and 14 (CI/CD).

**Out of scope:**
- Actually executing `npm publish` (requires NPM_TOKEN secret in GitHub Actions — user sets this up)
- Plan 8 analyzers (`wp_seo_analyze_post`, `wp_seo_suggest_internal_links`) — separate plan
- WordPress.org plugin directory submission (v1.5)

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/tools/system/
│   ├── index.ts                       # MODIFIED — add 2 new tools
│   ├── get-site-info.ts               # NEW
│   └── detect-page-builder.ts         # NEW
├── tests/unit/tools/
│   ├── system-get-site-info.test.ts   # NEW
│   └── system-detect-page-builder.test.ts # NEW
├── .releaserc.json                    # NEW — semantic-release config
├── CHANGELOG.md                       # NEW — generated header
├── .github/
│   └── workflows/
│       ├── ci.yml                     # NEW — lint+test on PR/push
│       ├── release.yml                # NEW — semantic-release on main
│       └── plugin-release.yml         # NEW — package wp-plugin .zip on tag
├── package.json                       # MODIFIED — add semantic-release deps
└── README.md                          # MODIFIED — v0.9 update
```

---

## Task 1: `wp_get_site_info`

**Files:**
- Create: `src/tools/system/get-site-info.ts`, `tests/unit/tools/system-get-site-info.test.ts`

- [ ] **Step 1.1: Write the failing test**

```ts
// tests/unit/tools/system-get-site-info.test.ts
import { describe, it, expect, vi } from 'vitest';
import { getSiteInfoTool } from '../../../src/tools/system/get-site-info.js';
import type { WPClient } from '../../../src/wp-client.js';

const sampleRoot = {
  name: 'My Site',
  description: 'Just another WordPress site',
  url: 'https://example.com',
  home: 'https://example.com',
  gmt_offset: 0,
  timezone_string: 'Europe/Madrid',
  namespaces: ['wp/v2', 'mcp/v1'],
  site_logo: 42,
  site_icon: 0,
};

const sampleSettings = {
  title: 'My Site',
  description: 'Just another WordPress site',
  url: 'https://example.com',
  email: 'admin@example.com',
  timezone: 'Europe/Madrid',
  date_format: 'F j, Y',
  time_format: 'g:i a',
  start_of_week: 1,
  language: 'es_ES',
  use_smilies: true,
  default_category: 1,
  default_post_format: '0',
  posts_per_page: 10,
  default_ping_status: 'open',
  default_comment_status: 'open',
};

function mockClient(rootResult: unknown, settingsResult: unknown, settingsThrows?: unknown): WPClient {
  return {
    request: vi.fn(async (path: string) => {
      if (path === '/wp/v2/settings') {
        if (settingsThrows) throw settingsThrows;
        return settingsResult;
      }
      return rootResult;
    }),
    config: { wp: { url: 'https://example.com' } },
    logger: { error: vi.fn(), warn: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_site_info', () => {
  it('returns combined site info from root + settings', async () => {
    const client = mockClient(sampleRoot, sampleSettings);
    const result = await getSiteInfoTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        title: string;
        description: string;
        url: string;
        timezone: string;
        language: string | null;
        posts_per_page: number;
        sitemap_url: string;
      };
      expect(data.title).toBe('My Site');
      expect(data.description).toBe('Just another WordPress site');
      expect(data.url).toBe('https://example.com');
      expect(data.timezone).toBe('Europe/Madrid');
      expect(data.language).toBe('es_ES');
      expect(data.posts_per_page).toBe(10);
      expect(data.sitemap_url).toBe('https://example.com/wp-sitemap.xml');
    }
  });

  it('still returns basic info when settings endpoint requires more permissions and fails', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(sampleRoot, undefined, new WPError('forbidden', 'no'));
    const result = await getSiteInfoTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        title: string;
        url: string;
        language: string | null;
        admin_email: string | null;
      };
      expect(data.title).toBe('My Site');
      expect(data.url).toBe('https://example.com');
      expect(data.language).toBeNull();
      expect(data.admin_email).toBeNull();
    }
  });

  it('requires read tier', async () => {
    const client = mockClient(sampleRoot, sampleSettings);
    await getSiteInfoTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 1.2: Run, see fail**

```bash
npx vitest run tests/unit/tools/system-get-site-info.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 1.3: Implement `src/tools/system/get-site-info.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({}).strict();

interface WPRoot {
  name?: string;
  description?: string;
  url?: string;
  home?: string;
  timezone_string?: string;
  gmt_offset?: number;
  namespaces?: string[];
  site_logo?: number;
  site_icon?: number;
}

interface WPSettings {
  title?: string;
  description?: string;
  url?: string;
  email?: string;
  timezone?: string;
  date_format?: string;
  time_format?: string;
  start_of_week?: number;
  language?: string;
  posts_per_page?: number;
  default_category?: number;
  default_comment_status?: string;
  default_ping_status?: string;
}

export function getSiteInfoTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_get_site_info',
    description:
      'Read site-level configuration: title, tagline, URL, language, timezone, date/time formats, posts-per-page, sitemap URL, and admin email (if accessible). Combines /wp-json/ root with /wp-json/wp/v2/settings (admin-only). Sitemap URL points to the native /wp-sitemap.xml (WP 5.5+).',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');
      const root = await client.request<WPRoot>('/');

      let settings: WPSettings | null = null;
      try {
        settings = await client.request<WPSettings>('/wp/v2/settings');
      } catch (err) {
        if (!(err instanceof WPError) || (err.code !== 'forbidden' && err.code !== 'auth_failed')) {
          throw err;
        }
        // Settings endpoint requires manage_options; fall back to root-only info.
      }

      const url = settings?.url ?? root.url ?? client.config.wp.url;
      const trimmedUrl = url.replace(/\/+$/, '');

      return {
        title: settings?.title ?? root.name ?? null,
        description: settings?.description ?? root.description ?? null,
        url: trimmedUrl,
        admin_email: settings?.email ?? null,
        timezone: settings?.timezone ?? root.timezone_string ?? null,
        gmt_offset: root.gmt_offset ?? null,
        language: settings?.language ?? null,
        date_format: settings?.date_format ?? null,
        time_format: settings?.time_format ?? null,
        start_of_week: settings?.start_of_week ?? null,
        posts_per_page: settings?.posts_per_page ?? null,
        default_category_id: settings?.default_category ?? null,
        default_comment_status: settings?.default_comment_status ?? null,
        default_ping_status: settings?.default_ping_status ?? null,
        sitemap_url: `${trimmedUrl}/wp-sitemap.xml`,
        site_logo_id: root.site_logo || null,
        site_icon_id: root.site_icon || null,
        rest_namespaces: root.namespaces ?? [],
      };
    },
  });
}
```

- [ ] **Step 1.4: Run, see green**

Expected: 3 tests pass.

- [ ] **Step 1.5: Commit**

```bash
git add src/tools/system/get-site-info.ts tests/unit/tools/system-get-site-info.test.ts
git commit -m "feat(tools/system): wp_get_site_info combining root + settings + sitemap URL"
```

---

## Task 2: `wp_detect_page_builder`

**Files:**
- Create: `src/tools/system/detect-page-builder.ts`, `tests/unit/tools/system-detect-page-builder.test.ts`

- [ ] **Step 2.1: Write the failing test**

```ts
// tests/unit/tools/system-detect-page-builder.test.ts
import { describe, it, expect, vi } from 'vitest';
import { detectPageBuilderTool } from '../../../src/tools/system/detect-page-builder.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(infoResult: unknown, infoThrows?: unknown): WPClient {
  return {
    request: vi.fn(async (path: string) => {
      if (path === '/mcp/v1/plugins') {
        if (infoThrows) throw infoThrows;
        return infoResult;
      }
      return null;
    }),
    logger: { error: vi.fn(), warn: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_detect_page_builder', () => {
  it('detects Elementor when active plugin file matches', async () => {
    const client = mockClient({
      active: [
        { file: 'elementor/elementor.php', name: 'Elementor', version: '3.20.0' },
        { file: 'classic-editor/classic-editor.php', name: 'Classic Editor', version: '1.6' },
      ],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        builders: Array<{ name: string; active: boolean; version: string | null }>;
        any_active: boolean;
        warning: string | null;
      };
      const elementor = data.builders.find((b) => b.name === 'Elementor');
      expect(elementor?.active).toBe(true);
      expect(elementor?.version).toBe('3.20.0');
      expect(data.any_active).toBe(true);
      expect(data.warning).toContain('Elementor');
    }
  });

  it('detects Divi via theme name (page builder bundled with the theme)', async () => {
    const client = mockClient({
      active: [{ file: 'divi-builder/divi-builder.php', name: 'Divi Builder', version: '4.20' }],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { any_active: boolean };
      expect(data.any_active).toBe(true);
    }
  });

  it('returns none-active when no page builder is installed', async () => {
    const client = mockClient({
      active: [{ file: 'akismet/akismet.php', name: 'Akismet', version: '5.1' }],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        any_active: boolean;
        warning: string | null;
        builders: Array<{ active: boolean }>;
      };
      expect(data.any_active).toBe(false);
      expect(data.warning).toBeNull();
      expect(data.builders.every((b) => !b.active)).toBe(true);
    }
  });

  it('returns informative response when bridge plugin is not installed', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no route', {}, 404));
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { bridge_required: boolean; message: string };
      expect(data.bridge_required).toBe(true);
      expect(data.message).toContain('mcp-wordpress-bridge');
    }
  });

  it('requires read tier', async () => {
    const client = mockClient({ active: [] });
    await detectPageBuilderTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
```

- [ ] **Step 2.2: Run, see fail**

- [ ] **Step 2.3: Implement `src/tools/system/detect-page-builder.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { WPError } from '../../utils/errors.js';

const inputSchema = z.object({}).strict();

interface PluginInfo {
  file: string;
  name: string;
  version: string;
}

interface PluginsResponse {
  active: PluginInfo[];
}

interface BuilderSignature {
  name: string;
  /** Match against plugin file path (case-insensitive substring). */
  file_patterns: string[];
  /** Match against plugin display name (case-insensitive substring). */
  name_patterns: string[];
  impact: string;
}

const SIGNATURES: BuilderSignature[] = [
  {
    name: 'Elementor',
    file_patterns: ['elementor/', 'elementor-pro/'],
    name_patterns: ['elementor'],
    impact: 'Elementor stores content in _elementor_data post meta — post_content is empty or contains shortcodes. The MCP cannot edit Elementor content via posts tools.',
  },
  {
    name: 'Divi Builder',
    file_patterns: ['divi-builder/', 'divi/'],
    name_patterns: ['divi'],
    impact: 'Divi stores its layouts in _et_pb_use_builder + shortcodes inside post_content. Editing via wp_posts_update may strip or break the layout.',
  },
  {
    name: 'Beaver Builder',
    file_patterns: ['beaver-builder-lite-version/', 'bb-plugin/'],
    name_patterns: ['beaver builder'],
    impact: 'Beaver Builder stores layouts in _fl_builder_data post meta. The MCP cannot edit Beaver content via posts tools.',
  },
  {
    name: 'WPBakery',
    file_patterns: ['js_composer/', 'wpbakery-page-builder/'],
    name_patterns: ['wpbakery', 'js_composer', 'visual composer'],
    impact: 'WPBakery (formerly Visual Composer) stores layouts as shortcodes inside post_content. Editing may break complex layouts.',
  },
];

export function detectPageBuilderTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_detect_page_builder',
    description:
      'Detect whether Elementor, Divi, Beaver Builder, or WPBakery (visual page builders) are active. These store content outside of post_content, which limits what the MCP can edit. Requires the mcp-wordpress-bridge companion plugin to enumerate plugins.',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      client.modeGuard.require('read');

      let plugins: PluginsResponse;
      try {
        plugins = await client.request<PluginsResponse>('/mcp/v1/plugins');
      } catch (err) {
        if (err instanceof WPError && (err.code === 'not_found' || (err.httpStatus === 404))) {
          return {
            bridge_required: true,
            message:
              'The mcp-wordpress-bridge companion plugin is required to enumerate active plugins. Install it from https://github.com/iamsamuelfraga/mcp-wordpress/releases and try again.',
            builders: SIGNATURES.map((s) => ({ name: s.name, active: false, version: null, impact: s.impact })),
            any_active: false,
            warning: null,
          };
        }
        throw err;
      }

      const active = plugins.active ?? [];
      const builders = SIGNATURES.map((sig) => {
        const match = active.find((p) => {
          const fileLower = p.file.toLowerCase();
          const nameLower = (p.name ?? '').toLowerCase();
          return (
            sig.file_patterns.some((pat) => fileLower.includes(pat.toLowerCase())) ||
            sig.name_patterns.some((pat) => nameLower.includes(pat.toLowerCase()))
          );
        });
        return {
          name: sig.name,
          active: Boolean(match),
          version: match?.version ?? null,
          impact: sig.impact,
        };
      });

      const activeBuilders = builders.filter((b) => b.active);
      const warning =
        activeBuilders.length > 0
          ? `Detected active page builder(s): ${activeBuilders.map((b) => b.name).join(', ')}. Content editing via wp_posts_update / wp_pages_update may not work as expected. SEO meta tools still work.`
          : null;

      return {
        bridge_required: false,
        builders,
        any_active: activeBuilders.length > 0,
        warning,
      };
    },
  });
}
```

- [ ] **Step 2.4: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 2.5: Commit**

```bash
git add src/tools/system/detect-page-builder.ts tests/unit/tools/system-detect-page-builder.test.ts
git commit -m "feat(tools/system): wp_detect_page_builder identifies Elementor/Divi/Beaver/WPBakery"
```

---

## Task 3: Register new system tools

**Files:**
- Modify: `src/tools/system/index.ts`

- [ ] **Step 3.1: Update the system factory**

Replace the contents of `src/tools/system/index.ts`:

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { healthCheckTool } from './health-check.js';
import { getSiteInfoTool } from './get-site-info.js';
import { detectPageBuilderTool } from './detect-page-builder.js';

export function getSystemTools(client: WPClient): ToolDefinition[] {
  return [healthCheckTool(client), getSiteInfoTool(client), detectPageBuilderTool(client)];
}
```

- [ ] **Step 3.2: Full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

All clean. Expected: **199 + 3 + 5 = 207 tests**.

- [ ] **Step 3.3: Smoke test** (Node 22 if available)

```bash
WP_URL=https://example.com WP_USER=admin WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names))"
```

Expected: count is `31` (29 + 2).

- [ ] **Step 3.4: Commit**

```bash
git add src/tools/system/index.ts
git commit -m "feat(tools/system): register get_site_info and detect_page_builder (3 tools total)"
```

---

## Task 4: Add semantic-release dev dependencies

**Files:**
- Modify: `package.json`

- [ ] **Step 4.1: Add semantic-release packages**

In `package.json`, add to `devDependencies` (alphabetical):

```json
    "@semantic-release/changelog": "^6.0.3",
    "@semantic-release/git": "^10.0.1",
    "@semantic-release/github": "^12.0.0",
    "@semantic-release/npm": "^13.0.0",
    "semantic-release": "^25.0.0",
```

- [ ] **Step 4.2: Install**

```bash
npm install --save-dev @semantic-release/changelog @semantic-release/git @semantic-release/github @semantic-release/npm semantic-release
```

- [ ] **Step 4.3: Add release script to `package.json` scripts**

Add (or update) in the `scripts` block:

```json
    "release": "semantic-release"
```

- [ ] **Step 4.4: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add semantic-release and plugins for automated npm publish"
```

---

## Task 5: `.releaserc.json`

**Files:**
- Create: `.releaserc.json`

- [ ] **Step 5.1: Create the config**

```json
{
  "branches": ["main"],
  "tagFormat": "v${version}",
  "plugins": [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    [
      "@semantic-release/changelog",
      {
        "changelogFile": "CHANGELOG.md"
      }
    ],
    [
      "@semantic-release/npm",
      {
        "npmPublish": true
      }
    ],
    [
      "@semantic-release/git",
      {
        "assets": ["package.json", "package-lock.json", "CHANGELOG.md"],
        "message": "chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}"
      }
    ],
    [
      "@semantic-release/github",
      {
        "assets": [
          {
            "path": "mcp-wordpress-bridge-*.zip",
            "label": "MCP WordPress Bridge companion plugin"
          }
        ]
      }
    ]
  ]
}
```

- [ ] **Step 5.2: Commit**

```bash
git add .releaserc.json
git commit -m "chore: configure semantic-release for npm + GitHub Release with plugin zip asset"
```

---

## Task 6: Initial CHANGELOG.md

**Files:**
- Create: `CHANGELOG.md`

- [ ] **Step 6.1: Create the initial file**

```markdown
# Changelog

All notable changes to this project will be documented in this file. This file is managed by [semantic-release](https://github.com/semantic-release/semantic-release).

The pre-1.0 milestones (v0.1 through v0.9) were developed before semantic-release was wired up. See the corresponding git tags and `docs/superpowers/plans/` for the historical record. From v1.0.0 onward, every release on `main` is automated.
```

- [ ] **Step 6.2: Commit**

```bash
git add CHANGELOG.md
git commit -m "chore: seed CHANGELOG.md (managed by semantic-release from v1.0.0)"
```

---

## Task 7: CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 7.1: Implement**

```yaml
name: CI

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

jobs:
  lint-and-test:
    name: Lint, type-check and test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Lint
        run: npm run lint

      - name: Type-check
        run: npm run type-check

      - name: Test (unit)
        run: npm test

      - name: Build
        run: npm run build

      - name: Format check
        run: npm run format:check

  php-syntax:
    name: PHP syntax check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup PHP
        uses: shivammathur/setup-php@v2
        with:
          php-version: '8.0'

      - name: Syntax check all PHP files
        run: find wp-plugin -name "*.php" -exec php -l {} \;
```

- [ ] **Step 7.2: Commit**

```bash
mkdir -p .github/workflows
git add .github/workflows/ci.yml
git commit -m "ci: lint, type-check, test, build on every PR + push to main"
```

---

## Task 8: Release workflow

**Files:**
- Create: `.github/workflows/release.yml`

- [ ] **Step 8.1: Implement**

```yaml
name: Release

on:
  push:
    branches: [main]

jobs:
  build-plugin-zip:
    name: Build companion plugin zip
    runs-on: ubuntu-latest
    outputs:
      zip-name: ${{ steps.zip.outputs.name }}
    steps:
      - uses: actions/checkout@v4

      - name: Determine zip name
        id: zip
        run: |
          VERSION=$(node -p "require('./package.json').version")
          echo "name=mcp-wordpress-bridge-${VERSION}.zip" >> $GITHUB_OUTPUT

      - name: Create plugin zip
        run: |
          cd wp-plugin
          zip -r "../${{ steps.zip.outputs.name }}" . -x '*.DS_Store' '__MACOSX/*' '*.git*'

      - name: Upload zip artifact
        uses: actions/upload-artifact@v4
        with:
          name: companion-plugin-zip
          path: ${{ steps.zip.outputs.name }}
          retention-days: 90

  release:
    name: Release to npm + GitHub
    needs: build-plugin-zip
    runs-on: ubuntu-latest
    permissions:
      contents: write
      issues: write
      pull-requests: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          registry-url: https://registry.npmjs.org

      - name: Install dependencies
        run: npm ci

      - name: Build
        run: npm run build

      - name: Download plugin zip
        uses: actions/download-artifact@v4
        with:
          name: companion-plugin-zip

      - name: Run semantic-release
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
        run: npx semantic-release
```

- [ ] **Step 8.2: Commit**

```bash
git add .github/workflows/release.yml
git commit -m "ci(release): semantic-release on push to main, plugin zip attached to GitHub Release"
```

---

## Task 9: README final update + tag v0.9.0-system

**Files:**
- Modify: `README.md`

- [ ] **Step 9.1: Update README — bump version and document system tools**

In `README.md`, change `## v0.8 — what works today` to `## v0.9 — what works today`, and after the Bulk section, append:

```markdown

### System
- `wp_health_check` (covered earlier) — REST namespaces + bridge + SEO plugin detection
- `wp_get_site_info` — title, tagline, URL, language, timezone, sitemap URL, posts-per-page
- `wp_detect_page_builder` — warn when Elementor/Divi/Beaver/WPBakery is active (their content can't be edited via posts tools)
```

Also, at the end of the README, add a `## Releases` section:

```markdown

## Releases

This project uses [semantic-release](https://github.com/semantic-release/semantic-release) to automate versioning, changelog generation, and publishing. Every push to `main` runs the release workflow:

- Inspects commits using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, etc.).
- Bumps the version accordingly (patch / minor / major).
- Updates `CHANGELOG.md`.
- Publishes to npm as `@iamsamuelfraga/mcp-wordpress`.
- Creates a GitHub Release with the companion plugin `.zip` attached.

To enable npm publishing, the repository owner must add an `NPM_TOKEN` secret in GitHub repo settings.
```

- [ ] **Step 9.2: Final QA gate**

```bash
npm run lint && npm run type-check && npm test && npm run build
```

All clean. 207 tests passing.

- [ ] **Step 9.3: Commit + tag**

```bash
git add README.md
git commit -m "docs: update README with v0.9 system tools and release pipeline"

git tag -a v0.9.0-system -m "System milestone: get_site_info + detect_page_builder + CI/CD pipeline (31 tools)"
git tag --list
```

---

## Done with Plan 10

At this point you have:
- 31 tools total (1 health + 8 posts + 5 pages + 4 media + 5 taxonomies + 1 search + 3 SEO + 2 bulk + 2 new system = 31)
- 207 unit tests passing
- Tag `v0.9.0-system`
- Full release pipeline: CI on PRs, semantic-release on `main`, plugin `.zip` packaged automatically

## The only thing left for v1.0.0

**Plan 8 — Analyzers + analysis tools.** Two final tools:
- `wp_seo_analyze_post` — Flesch-Kincaid readability + keyword density + headings hierarchy lint + word/sentence counts
- `wp_seo_suggest_internal_links` — given a keyword or post id, propose related posts as anchor candidates

Once Plan 8 lands, the next commit to `main` will be auto-tagged `v1.0.0` by semantic-release, publish to npm, and attach the plugin `.zip` to the GitHub Release. Plan 8 is the biggest remaining plan and deserves its own fresh session because the heuristics (multi-language tokenization, stopword lists, FK formula, ranking algorithm) are dense.
