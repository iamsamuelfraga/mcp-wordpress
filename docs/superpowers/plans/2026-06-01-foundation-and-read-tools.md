# mcp-wordpress — Plan 1: Foundation + Read-Only Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working MCP server that connects to a self-hosted WordPress site via Application Password and exposes `wp_health_check` and `wp_posts_list`. Everything underneath (config, errors, logger, audit, rate limiter, retry, cache, mode guard, tool framework, MCP stdio transport) is production-ready and ready to scale to the rest of the 33 tools in follow-up plans.

**Architecture:** TypeScript / Node ≥22, ESM modules. `WPClient` composes rate limiter (Bottleneck) + retry + LRU+TTL cache + mode guard + audit log + structured error mapping. Tools are factory functions returning `{ name, description, inputSchema, handler }` registered into the MCP `Server`. Stdio transport, JSON-RPC over stdin/stdout, all logs to stderr. Same engineering patterns as `mcp-pipedrive`.

**Tech Stack:** `@modelcontextprotocol/sdk` ^1.x, `zod` ^3.23, `bottleneck` ^2.19, `winston` ^3.13, `lru-cache` ^11, `vitest` ^4, `typescript` ^5.6, `eslint` ^9 + `typescript-eslint` ^8, `prettier` ^3.

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md`

**Out of scope for Plan 1 (covered in later plans):**
- Write tools (Plan 2: posts/pages/media/taxonomies CRUD)
- Companion PHP plugin (Plan 3)
- SEO Provider abstraction (Plan 4)
- Analyzers (Plan 5)
- Bulk operations (Plan 6)
- CI/CD release pipeline + WP.org plugin submission (Plan 7)

---

## File structure created by this plan

```
mcp-wordpress/
├── .gitignore
├── .editorconfig
├── .prettierrc
├── .nvmrc
├── eslint.config.js
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── docker-compose.test.yml
├── .env.example
├── README.md
├── LICENSE
├── src/
│   ├── index.ts                          # MCP server bootstrap, stdio transport
│   ├── config.ts                         # Env var loader (Zod-validated)
│   ├── types.ts                          # ToolResponse, ErrorCode, RequestId
│   ├── wp-client.ts                      # WPClient: composes all middleware
│   ├── utils/
│   │   ├── logger.ts                     # winston, stderr only
│   │   ├── audit.ts                      # JSON lines writer for write ops
│   │   ├── errors.ts                     # Error classes + WP REST error mapping
│   │   ├── request-id.ts                 # crypto.randomUUID() based IDs
│   │   ├── rate-limiter.ts               # Bottleneck wrapper
│   │   ├── retry.ts                      # Exponential backoff + jitter
│   │   ├── cache.ts                      # LRU + TTL wrapper
│   │   ├── mode-guard.ts                 # Enforces read-only / safe / full
│   │   ├── response.ts                   # ok() / fail() helpers
│   │   └── zod-to-json-schema.ts         # Bridges Zod schemas to MCP inputSchema
│   ├── tools/
│   │   ├── index.ts                      # registers all tools
│   │   ├── tool.ts                       # ToolDefinition type + helper
│   │   ├── system/
│   │   │   ├── index.ts
│   │   │   └── health-check.ts
│   │   └── posts/
│   │       ├── index.ts
│   │       └── list.ts
└── tests/
    ├── unit/
    │   ├── config.test.ts
    │   ├── errors.test.ts
    │   ├── cache.test.ts
    │   ├── retry.test.ts
    │   ├── mode-guard.test.ts
    │   └── tools/
    │       ├── health-check.test.ts
    │       └── posts-list.test.ts
    └── integration/
        └── health.test.ts                # against Dockerized WP
```

---

## Task 1: Repository scaffold and tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `.editorconfig`, `.nvmrc`, `vitest.config.ts`, `LICENSE`, `README.md`

- [ ] **Step 1.1: Create `.nvmrc`**

```
22
```

- [ ] **Step 1.2: Create `.gitignore`**

```
node_modules/
dist/
*.log
.env
.env.local
coverage/
.DS_Store
~/.local/state/mcp-wordpress/
audit.log
.vitest-cache/
```

- [ ] **Step 1.3: Create `.editorconfig`**

```
root = true

[*]
indent_style = space
indent_size = 2
end_of_line = lf
charset = utf-8
trim_trailing_whitespace = true
insert_final_newline = true

[*.md]
trim_trailing_whitespace = false
```

- [ ] **Step 1.4: Create `.prettierrc`**

```json
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "es5",
  "printWidth": 100,
  "tabWidth": 2,
  "arrowParens": "always"
}
```

- [ ] **Step 1.5: Create `LICENSE`** (MIT, current year, Samuel Fraga)

```
MIT License

Copyright (c) 2026 Samuel Fraga

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 1.6: Create `package.json`**

```json
{
  "name": "@iamsamuelfraga/mcp-wordpress",
  "version": "0.1.0",
  "description": "Model Context Protocol server for WordPress — content, SEO and marketing automation",
  "type": "module",
  "bin": {
    "mcp-wordpress": "./dist/index.js"
  },
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "files": [
    "dist/",
    "LICENSE",
    "README.md"
  ],
  "engines": {
    "node": ">=22.0.0"
  },
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch",
    "start": "node dist/index.js",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "test:integration": "vitest run tests/integration",
    "lint": "eslint src tests",
    "lint:fix": "eslint src tests --fix",
    "format": "prettier --write \"src/**/*.ts\" \"tests/**/*.ts\"",
    "format:check": "prettier --check \"src/**/*.ts\" \"tests/**/*.ts\"",
    "type-check": "tsc --noEmit",
    "clean": "rm -rf dist"
  },
  "keywords": [
    "mcp",
    "model-context-protocol",
    "wordpress",
    "seo",
    "blog",
    "content",
    "marketing",
    "ai",
    "claude",
    "anthropic"
  ],
  "author": "Samuel Fraga",
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "https://github.com/iamsamuelfraga/mcp-wordpress.git"
  },
  "bugs": {
    "url": "https://github.com/iamsamuelfraga/mcp-wordpress/issues"
  },
  "homepage": "https://github.com/iamsamuelfraga/mcp-wordpress#readme",
  "publishConfig": {
    "access": "public"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "bottleneck": "^2.19.5",
    "lru-cache": "^11.0.0",
    "winston": "^3.13.0",
    "zod": "^3.23.0",
    "zod-to-json-schema": "^3.23.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@typescript-eslint/eslint-plugin": "^8.0.0",
    "@typescript-eslint/parser": "^8.0.0",
    "@vitest/coverage-v8": "^2.0.0",
    "eslint": "^9.0.0",
    "eslint-config-prettier": "^9.1.0",
    "prettier": "^3.3.0",
    "typescript": "^5.6.0",
    "typescript-eslint": "^8.0.0",
    "vitest": "^2.0.0"
  }
}
```

- [ ] **Step 1.7: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "noImplicitThis": true,
    "alwaysStrict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 1.8: Create `eslint.config.js`**

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      'no-console': ['error', { allow: ['error'] }],
    },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
    },
  },
  prettier
);
```

- [ ] **Step 1.9: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/integration/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts', 'src/**/*.d.ts'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
  },
});
```

- [ ] **Step 1.10: Create placeholder `README.md`**

```markdown
# mcp-wordpress

> Model Context Protocol server for WordPress — content, SEO and marketing automation

Work in progress. See `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` for the design.
```

- [ ] **Step 1.11: Install dependencies and verify install**

Run:
```bash
cd /Users/samu/workspace/mcp-wordpress
npm install
```

Expected: dependencies installed without errors, `node_modules/` created.

- [ ] **Step 1.12: Verify tooling**

Run:
```bash
npx tsc --noEmit
npx eslint --version
npx prettier --version
npx vitest --version
```

Expected: each command prints a version with no errors. `tsc --noEmit` may say "No inputs were found" — that's OK at this point because `src/` is empty.

- [ ] **Step 1.13: Commit**

```bash
git add .gitignore .editorconfig .prettierrc .nvmrc eslint.config.js package.json package-lock.json tsconfig.json vitest.config.ts LICENSE README.md
git commit -m "chore: scaffold repo with TypeScript, ESLint, Prettier, Vitest tooling"
```

---

## Task 2: Project directory skeleton

**Files:**
- Create empty index files to lock the layout in.

- [ ] **Step 2.1: Create directories and entry-point stub**

```bash
mkdir -p src/utils src/tools/system src/tools/posts tests/unit tests/unit/tools tests/integration
```

- [ ] **Step 2.2: Create `src/index.ts` placeholder**

```ts
// Bootstrap is implemented in a later task; this file exists so tsconfig has an entry.
export {};
```

- [ ] **Step 2.3: Verify `npm run build`**

Run:
```bash
npm run build
```

Expected: `dist/index.js` and `dist/index.d.ts` created with no errors.

- [ ] **Step 2.4: Commit**

```bash
git add src/ tests/
git commit -m "chore: scaffold src/ and tests/ layout"
```

---

## Task 3: Configuration module

**Files:**
- Create: `src/config.ts`
- Test: `tests/unit/config.test.ts`

- [ ] **Step 3.1: Write failing test**

Create `tests/unit/config.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig, ConfigError } from '../../src/config.js';

describe('loadConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (k.startsWith('WP_') || ['MODE', 'TOOLSETS', 'RATE_LIMIT_RPS', 'CACHE_TTL_SECONDS', 'LOG_LEVEL', 'AUDIT_LOG_PATH', 'SEO_PROVIDER', 'TIMEOUT_MS'].includes(k)) {
        delete process.env[k];
      }
    }
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('loads minimal valid config', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    const cfg = loadConfig();
    expect(cfg.wp.url).toBe('https://example.com');
    expect(cfg.wp.user).toBe('admin');
    expect(cfg.wp.appPassword).toBe('aaaabbbbccccddddeeeeffff');
    expect(cfg.mode).toBe('safe');
    expect(cfg.rateLimitRps).toBe(10);
    expect(cfg.cacheTtlSeconds).toBe(300);
  });

  it('strips trailing slash from WP_URL', () => {
    process.env.WP_URL = 'https://example.com/';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(loadConfig().wp.url).toBe('https://example.com');
  });

  it('normalizes Application Password spaces', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = '  aaaa  bbbb cccc dddd eeee ffff  ';
    expect(loadConfig().wp.appPassword).toBe('aaaabbbbccccddddeeeeffff');
  });

  it('throws ConfigError when WP_URL missing', () => {
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('throws ConfigError on invalid WP_URL', () => {
    process.env.WP_URL = 'not-a-url';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('throws ConfigError when Application Password is wrong length', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'too short';
    expect(() => loadConfig()).toThrow(ConfigError);
  });

  it('parses MODE correctly', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    process.env.MODE = 'read-only';
    expect(loadConfig().mode).toBe('read-only');
  });

  it('parses TOOLSETS into a Set', () => {
    process.env.WP_URL = 'https://example.com';
    process.env.WP_USER = 'admin';
    process.env.WP_APP_PASSWORD = 'aaaa bbbb cccc dddd eeee ffff';
    process.env.TOOLSETS = 'posts,system';
    const cfg = loadConfig();
    expect(cfg.toolsets.has('posts')).toBe(true);
    expect(cfg.toolsets.has('system')).toBe(true);
    expect(cfg.toolsets.has('media')).toBe(false);
  });
});
```

- [ ] **Step 3.2: Run test, see it fail**

Run:
```bash
npx vitest run tests/unit/config.test.ts
```

Expected: FAIL — `Cannot find module '../../src/config.js'`.

- [ ] **Step 3.3: Implement `src/config.ts`**

```ts
import { z } from 'zod';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const VALID_TOOLSETS = ['posts', 'pages', 'media', 'taxonomies', 'search', 'seo', 'bulk', 'system'] as const;

const rawSchema = z.object({
  WP_URL: z
    .string()
    .url('WP_URL must be a valid URL like https://your-site.com')
    .transform((v) => v.replace(/\/+$/, '')),
  WP_USER: z.string().min(1, 'WP_USER cannot be empty'),
  WP_APP_PASSWORD: z
    .string()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine(
      (v) => v.length === 24,
      'WP_APP_PASSWORD must be 24 characters (typically displayed as 6 groups of 4 separated by spaces)'
    ),
  MODE: z.enum(['read-only', 'safe', 'full']).default('safe'),
  TOOLSETS: z.string().optional(),
  RATE_LIMIT_RPS: z.coerce.number().int().positive().default(10),
  CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(300),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  AUDIT_LOG_PATH: z.string().optional(),
  SEO_PROVIDER: z.enum(['auto', 'bridge', 'yoast', 'rankmath', 'null']).default('auto'),
  TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
});

export interface AppConfig {
  wp: { url: string; user: string; appPassword: string };
  mode: 'read-only' | 'safe' | 'full';
  toolsets: Set<string>;
  rateLimitRps: number;
  cacheTtlSeconds: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  auditLogPath: string;
  seoProvider: 'auto' | 'bridge' | 'yoast' | 'rankmath' | 'null';
  timeoutMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new ConfigError(`Invalid configuration:\n${issues}`);
  }
  const raw = parsed.data;

  let toolsets: Set<string>;
  if (raw.TOOLSETS) {
    const requested = raw.TOOLSETS.split(',').map((t) => t.trim()).filter(Boolean);
    for (const t of requested) {
      if (!VALID_TOOLSETS.includes(t as (typeof VALID_TOOLSETS)[number])) {
        throw new ConfigError(`Invalid toolset "${t}". Valid: ${VALID_TOOLSETS.join(', ')}`);
      }
    }
    toolsets = new Set(requested);
  } else {
    toolsets = new Set<string>(VALID_TOOLSETS);
  }

  const home = env.HOME ?? '/tmp';
  const auditLogPath = raw.AUDIT_LOG_PATH ?? `${home}/.local/state/mcp-wordpress/audit.log`;

  return {
    wp: { url: raw.WP_URL, user: raw.WP_USER, appPassword: raw.WP_APP_PASSWORD },
    mode: raw.MODE,
    toolsets,
    rateLimitRps: raw.RATE_LIMIT_RPS,
    cacheTtlSeconds: raw.CACHE_TTL_SECONDS,
    logLevel: raw.LOG_LEVEL,
    auditLogPath,
    seoProvider: raw.SEO_PROVIDER,
    timeoutMs: raw.TIMEOUT_MS,
  };
}
```

- [ ] **Step 3.4: Run tests, see them pass**

Run:
```bash
npx vitest run tests/unit/config.test.ts
```

Expected: 8 passing tests.

- [ ] **Step 3.5: Commit**

```bash
git add src/config.ts tests/unit/config.test.ts
git commit -m "feat(config): load and validate env vars via zod"
```

---

## Task 4: Logger

**Files:**
- Create: `src/utils/logger.ts`

- [ ] **Step 4.1: Implement logger**

```ts
import winston from 'winston';
import type { AppConfig } from '../config.js';

export type LogLevel = AppConfig['logLevel'];

export class Logger {
  private logger: winston.Logger;

  constructor(level: LogLevel = 'info') {
    this.logger = winston.createLogger({
      level,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports: [
        // MCP servers MUST keep stdout clean for JSON-RPC. Everything goes to stderr.
        new winston.transports.Console({
          stderrLevels: ['error', 'warn', 'info', 'debug'],
        }),
      ],
    });
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.logger.debug(message, meta);
  }
  info(message: string, meta?: Record<string, unknown>): void {
    this.logger.info(message, meta);
  }
  warn(message: string, meta?: Record<string, unknown>): void {
    this.logger.warn(message, meta);
  }
  error(message: string, meta?: Record<string, unknown>): void {
    this.logger.error(message, meta);
  }
  child(meta: Record<string, unknown>): Logger {
    const childLogger = new Logger(this.logger.level as LogLevel);
    childLogger.logger = this.logger.child(meta);
    return childLogger;
  }
}
```

- [ ] **Step 4.2: Build to catch any TS errors**

Run:
```bash
npm run build
```

Expected: no errors.

- [ ] **Step 4.3: Commit**

```bash
git add src/utils/logger.ts
git commit -m "feat(logger): winston logger with stderr-only transport for MCP compatibility"
```

---

## Task 5: Error types and codes

**Files:**
- Create: `src/utils/errors.ts`
- Test: `tests/unit/errors.test.ts`

- [ ] **Step 5.1: Write failing test**

Create `tests/unit/errors.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { WPError, mapWPRestError } from '../../src/utils/errors.js';

describe('WPError', () => {
  it('preserves code, message, and details', () => {
    const err = new WPError('auth_failed', 'bad creds', { user: 'x' });
    expect(err.code).toBe('auth_failed');
    expect(err.message).toBe('bad creds');
    expect(err.details).toEqual({ user: 'x' });
    expect(err.name).toBe('WPError');
  });
});

describe('mapWPRestError', () => {
  it('maps rest_forbidden to forbidden', () => {
    const err = mapWPRestError(403, { code: 'rest_forbidden', message: 'no perm' });
    expect(err.code).toBe('forbidden');
  });

  it('maps rest_post_invalid_id to not_found', () => {
    const err = mapWPRestError(404, { code: 'rest_post_invalid_id', message: 'missing' });
    expect(err.code).toBe('not_found');
  });

  it('maps 401 to auth_failed with actionable hint', () => {
    const err = mapWPRestError(401, { code: 'rest_not_logged_in', message: 'unauth' });
    expect(err.code).toBe('auth_failed');
    expect(err.message).toContain('Application Password');
  });

  it('maps rest_no_route to actionable wp_rest_error', () => {
    const err = mapWPRestError(404, { code: 'rest_no_route', message: 'no route' });
    expect(err.code).toBe('wp_rest_error');
    expect(err.message).toContain('permalink');
  });

  it('maps 429 to rate_limited', () => {
    const err = mapWPRestError(429, { code: 'too_many_requests', message: 'slow down' });
    expect(err.code).toBe('rate_limited');
  });

  it('falls back to wp_rest_error for unknown codes', () => {
    const err = mapWPRestError(500, { code: 'something_weird', message: 'oops' });
    expect(err.code).toBe('wp_rest_error');
  });
});
```

- [ ] **Step 5.2: Run test, see it fail**

Run: `npx vitest run tests/unit/errors.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 5.3: Implement `src/utils/errors.ts`**

```ts
export type ErrorCode =
  | 'auth_failed'
  | 'not_found'
  | 'forbidden'
  | 'rate_limited'
  | 'validation'
  | 'wp_rest_error'
  | 'mode_blocked'
  | 'confirm_required'
  | 'timeout'
  | 'network';

export class WPError extends Error {
  readonly code: ErrorCode;
  readonly details?: unknown;
  readonly httpStatus?: number;

  constructor(code: ErrorCode, message: string, details?: unknown, httpStatus?: number) {
    super(message);
    this.name = 'WPError';
    this.code = code;
    this.details = details;
    this.httpStatus = httpStatus;
  }
}

interface WPRestErrorBody {
  code: string;
  message: string;
  data?: { status?: number; [k: string]: unknown };
}

export function mapWPRestError(httpStatus: number, body: WPRestErrorBody): WPError {
  if (body.code === 'rest_no_route') {
    return new WPError(
      'wp_rest_error',
      'REST API route not found. Check that your WordPress permalink structure is not set to "Plain" (Settings → Permalinks).',
      body,
      httpStatus
    );
  }

  if (httpStatus === 401 || body.code === 'rest_not_logged_in' || body.code === 'rest_authentication_failed') {
    return new WPError(
      'auth_failed',
      'Authentication failed. Verify WP_USER and that WP_APP_PASSWORD is a valid Application Password (24 chars, displayed as 6 groups of 4 in WP Admin).',
      body,
      httpStatus
    );
  }

  if (httpStatus === 403 || body.code === 'rest_forbidden' || body.code === 'rest_cannot_view') {
    return new WPError('forbidden', body.message ?? 'Forbidden', body, httpStatus);
  }

  if (httpStatus === 404 || /invalid_id$/.test(body.code) || /_not_found$/.test(body.code)) {
    return new WPError('not_found', body.message ?? 'Not found', body, httpStatus);
  }

  if (httpStatus === 429 || body.code === 'too_many_requests') {
    return new WPError('rate_limited', body.message ?? 'Rate limited by server', body, httpStatus);
  }

  if (httpStatus === 400 || body.code?.startsWith('rest_invalid_param')) {
    return new WPError('validation', body.message ?? 'Validation failed', body, httpStatus);
  }

  return new WPError(
    'wp_rest_error',
    body.message ?? `WordPress REST error (HTTP ${httpStatus})`,
    body,
    httpStatus
  );
}
```

- [ ] **Step 5.4: Run tests, see them pass**

Run: `npx vitest run tests/unit/errors.test.ts`
Expected: 6 passing tests.

- [ ] **Step 5.5: Commit**

```bash
git add src/utils/errors.ts tests/unit/errors.test.ts
git commit -m "feat(errors): WPError class and WP REST error mapping with actionable messages"
```

---

## Task 6: Request ID and base types

**Files:**
- Create: `src/utils/request-id.ts`, `src/types.ts`

- [ ] **Step 6.1: Implement request-id**

```ts
// src/utils/request-id.ts
import { randomUUID } from 'node:crypto';

export function newRequestId(): string {
  return `r_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
```

- [ ] **Step 6.2: Implement shared types**

```ts
// src/types.ts
import type { ErrorCode } from './utils/errors.js';

export interface ToolMeta {
  request_id: string;
  duration_ms: number;
  cached?: boolean;
  warnings?: string[];
}

export interface ToolError {
  code: ErrorCode;
  message: string;
  details?: unknown;
  request_id: string;
}

export type ToolResponse<T> =
  | { ok: true; data: T; meta: ToolMeta }
  | { ok: false; error: ToolError };

export type Toolset = 'posts' | 'pages' | 'media' | 'taxonomies' | 'search' | 'seo' | 'bulk' | 'system';
```

- [ ] **Step 6.3: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 6.4: Commit**

```bash
git add src/utils/request-id.ts src/types.ts
git commit -m "feat(types): ToolResponse, ToolMeta, ToolError shared types + request ID generator"
```

---

## Task 7: Response formatter helpers

**Files:**
- Create: `src/utils/response.ts`

- [ ] **Step 7.1: Implement helpers**

```ts
// src/utils/response.ts
import type { ToolMeta, ToolResponse } from '../types.js';
import { WPError, type ErrorCode } from './errors.js';

export function ok<T>(
  data: T,
  meta: { request_id: string; duration_ms: number; cached?: boolean; warnings?: string[] }
): ToolResponse<T> {
  const m: ToolMeta = {
    request_id: meta.request_id,
    duration_ms: meta.duration_ms,
  };
  if (meta.cached !== undefined) m.cached = meta.cached;
  if (meta.warnings !== undefined && meta.warnings.length > 0) m.warnings = meta.warnings;
  return { ok: true, data, meta: m };
}

export function fail(
  code: ErrorCode,
  message: string,
  request_id: string,
  details?: unknown
): { ok: false; error: { code: ErrorCode; message: string; request_id: string; details?: unknown } } {
  return {
    ok: false,
    error: { code, message, request_id, ...(details !== undefined ? { details } : {}) },
  };
}

export function failFromError(
  err: unknown,
  request_id: string
): { ok: false; error: { code: ErrorCode; message: string; request_id: string; details?: unknown } } {
  if (err instanceof WPError) {
    return fail(err.code, err.message, request_id, err.details);
  }
  const message = err instanceof Error ? err.message : String(err);
  return fail('network', message, request_id);
}
```

- [ ] **Step 7.2: Build to verify**

Run: `npm run build`
Expected: no errors. If `as any` causes lint warning, leave it — this is intentional internal shaping.

- [ ] **Step 7.3: Commit**

```bash
git add src/utils/response.ts
git commit -m "feat(response): ok/fail/failFromError helpers for consistent ToolResponse shape"
```

---

## Task 8: Mode guard

**Files:**
- Create: `src/utils/mode-guard.ts`
- Test: `tests/unit/mode-guard.test.ts`

- [ ] **Step 8.1: Write failing test**

Create `tests/unit/mode-guard.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { ModeGuard } from '../../src/utils/mode-guard.js';
import { WPError } from '../../src/utils/errors.js';

describe('ModeGuard', () => {
  it('read-only mode allows read', () => {
    const g = new ModeGuard('read-only');
    expect(() => g.require('read')).not.toThrow();
  });

  it('read-only mode blocks write-safe', () => {
    const g = new ModeGuard('read-only');
    expect(() => g.require('write-safe')).toThrow(WPError);
  });

  it('safe mode allows read, write-safe, publish, delete-trash', () => {
    const g = new ModeGuard('safe');
    expect(() => g.require('read')).not.toThrow();
    expect(() => g.require('write-safe')).not.toThrow();
    expect(() => g.require('publish')).not.toThrow();
    expect(() => g.require('delete-trash')).not.toThrow();
  });

  it('safe mode blocks hard-delete and bulk', () => {
    const g = new ModeGuard('safe');
    expect(() => g.require('hard-delete')).toThrow(WPError);
    expect(() => g.require('bulk')).toThrow(WPError);
  });

  it('full mode allows everything', () => {
    const g = new ModeGuard('full');
    expect(() => g.require('read')).not.toThrow();
    expect(() => g.require('write-safe')).not.toThrow();
    expect(() => g.require('publish')).not.toThrow();
    expect(() => g.require('delete-trash')).not.toThrow();
    expect(() => g.require('hard-delete')).not.toThrow();
    expect(() => g.require('bulk')).not.toThrow();
  });

  it('throws WPError with code mode_blocked', () => {
    const g = new ModeGuard('read-only');
    try {
      g.require('write-safe');
      expect.fail('expected throw');
    } catch (e) {
      expect(e).toBeInstanceOf(WPError);
      expect((e as WPError).code).toBe('mode_blocked');
    }
  });
});
```

- [ ] **Step 8.2: Run test, see it fail**

Run: `npx vitest run tests/unit/mode-guard.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 8.3: Implement `src/utils/mode-guard.ts`**

```ts
import { WPError } from './errors.js';
import type { AppConfig } from '../config.js';

export type Tier = 'read' | 'write-safe' | 'publish' | 'delete-trash' | 'hard-delete' | 'bulk';

const TIER_ALLOWED: Record<AppConfig['mode'], Set<Tier>> = {
  'read-only': new Set(['read']),
  safe: new Set(['read', 'write-safe', 'publish', 'delete-trash']),
  full: new Set(['read', 'write-safe', 'publish', 'delete-trash', 'hard-delete', 'bulk']),
};

export class ModeGuard {
  constructor(private readonly mode: AppConfig['mode']) {}

  require(tier: Tier): void {
    if (!TIER_ALLOWED[this.mode].has(tier)) {
      throw new WPError(
        'mode_blocked',
        `Operation requires a less-restrictive mode. Current MODE="${this.mode}", required tier="${tier}". Set MODE=full to enable.`,
        { mode: this.mode, requiredTier: tier }
      );
    }
  }
}
```

- [ ] **Step 8.4: Run tests, see them pass**

Run: `npx vitest run tests/unit/mode-guard.test.ts`
Expected: 6 passing tests.

- [ ] **Step 8.5: Commit**

```bash
git add src/utils/mode-guard.ts tests/unit/mode-guard.test.ts
git commit -m "feat(mode-guard): enforce read-only / safe / full tier permissions"
```

---

## Task 9: LRU + TTL cache

**Files:**
- Create: `src/utils/cache.ts`
- Test: `tests/unit/cache.test.ts`

- [ ] **Step 9.1: Write failing test**

Create `tests/unit/cache.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ResponseCache } from '../../src/utils/cache.js';

describe('ResponseCache', () => {
  beforeEach(() => vi.useFakeTimers());

  it('returns undefined for missing key', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    expect(c.get('GET /x', {})).toBeUndefined();
  });

  it('stores and retrieves a value', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    c.set('GET /x', { a: 1 }, { foo: 'bar' });
    expect(c.get('GET /x', { foo: 'bar' })).toEqual({ foo: 'bar' });
  });

  it('different params → different keys', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    c.set('GET /x', { a: 1 }, { foo: 'one' });
    c.set('GET /x', { a: 2 }, { foo: 'two' });
    expect(c.get('GET /x', { a: 1 })).toEqual({ foo: 'one' });
    expect(c.get('GET /x', { a: 2 })).toEqual({ foo: 'two' });
  });

  it('canonicalizes param order', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    c.set('GET /x', { a: 1, b: 2 }, { v: 1 });
    expect(c.get('GET /x', { b: 2, a: 1 })).toEqual({ v: 1 });
  });

  it('expires after TTL', () => {
    const c = new ResponseCache({ ttlSeconds: 1, max: 100 });
    c.set('GET /x', {}, { v: 1 });
    vi.advanceTimersByTime(1100);
    expect(c.get('GET /x', {})).toBeUndefined();
  });

  it('invalidate() removes matching prefix', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    c.set('GET /wp/v2/posts', {}, { v: 1 });
    c.set('GET /wp/v2/posts/123', {}, { v: 2 });
    c.set('GET /wp/v2/pages', {}, { v: 3 });
    c.invalidate('/wp/v2/posts');
    expect(c.get('GET /wp/v2/posts', {})).toBeUndefined();
    expect(c.get('GET /wp/v2/posts/123', {})).toBeUndefined();
    expect(c.get('GET /wp/v2/pages', {})).toEqual({ v: 3 });
  });

  it('disabled cache stores nothing', () => {
    const c = new ResponseCache({ ttlSeconds: 0, max: 100 });
    c.set('GET /x', {}, { v: 1 });
    expect(c.get('GET /x', {})).toBeUndefined();
  });
});
```

- [ ] **Step 9.2: Run test, see it fail**

Run: `npx vitest run tests/unit/cache.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 9.3: Implement `src/utils/cache.ts`**

```ts
import { LRUCache } from 'lru-cache';

interface CacheOptions {
  ttlSeconds: number;
  max: number;
}

function canonicalize(params: Record<string, unknown>): string {
  const keys = Object.keys(params).sort();
  return JSON.stringify(keys.map((k) => [k, params[k]]));
}

export class ResponseCache {
  private cache: LRUCache<string, unknown> | null;

  constructor(options: CacheOptions) {
    if (options.ttlSeconds <= 0) {
      this.cache = null;
      return;
    }
    this.cache = new LRUCache<string, unknown>({
      max: options.max,
      ttl: options.ttlSeconds * 1000,
    });
  }

  private key(path: string, params: Record<string, unknown>): string {
    return `${path}::${canonicalize(params)}`;
  }

  get<T>(path: string, params: Record<string, unknown>): T | undefined {
    if (!this.cache) return undefined;
    return this.cache.get(this.key(path, params)) as T | undefined;
  }

  set(path: string, params: Record<string, unknown>, value: unknown): void {
    if (!this.cache) return;
    this.cache.set(this.key(path, params), value);
  }

  invalidate(pathPrefix: string): void {
    if (!this.cache) return;
    for (const key of this.cache.keys()) {
      if (key.includes(pathPrefix)) this.cache.delete(key);
    }
  }

  clear(): void {
    this.cache?.clear();
  }
}
```

- [ ] **Step 9.4: Run tests, see them pass**

Run: `npx vitest run tests/unit/cache.test.ts`
Expected: 7 passing tests.

- [ ] **Step 9.5: Commit**

```bash
git add src/utils/cache.ts tests/unit/cache.test.ts
git commit -m "feat(cache): LRU + TTL cache with canonical param keys and prefix invalidation"
```

---

## Task 10: Retry with exponential backoff

**Files:**
- Create: `src/utils/retry.ts`
- Test: `tests/unit/retry.test.ts`

- [ ] **Step 10.1: Write failing test**

```ts
// tests/unit/retry.test.ts
import { describe, it, expect, vi } from 'vitest';
import { retry, isRetryableError } from '../../src/utils/retry.js';
import { WPError } from '../../src/utils/errors.js';

describe('isRetryableError', () => {
  it('retries on 429', () => {
    expect(isRetryableError(new WPError('rate_limited', '', {}, 429))).toBe(true);
  });
  it('retries on 5xx', () => {
    expect(isRetryableError(new WPError('wp_rest_error', '', {}, 503))).toBe(true);
  });
  it('does not retry on 4xx (except 429)', () => {
    expect(isRetryableError(new WPError('auth_failed', '', {}, 401))).toBe(false);
    expect(isRetryableError(new WPError('not_found', '', {}, 404))).toBe(false);
  });
  it('retries on network errors (no http status)', () => {
    expect(isRetryableError(new WPError('network', 'ECONNRESET'))).toBe(true);
  });
});

describe('retry', () => {
  it('returns result on first try if no error', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    const result = await retry(fn, { maxAttempts: 3, baseDelayMs: 0 });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries up to maxAttempts on retryable errors', async () => {
    const err = new WPError('rate_limited', 'busy', {}, 429);
    const fn = vi.fn().mockRejectedValueOnce(err).mockRejectedValueOnce(err).mockResolvedValueOnce('ok');
    const result = await retry(fn, { maxAttempts: 3, baseDelayMs: 0 });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('rethrows after exhausting attempts', async () => {
    const err = new WPError('rate_limited', 'busy', {}, 429);
    const fn = vi.fn().mockRejectedValue(err);
    await expect(retry(fn, { maxAttempts: 3, baseDelayMs: 0 })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-retryable errors', async () => {
    const err = new WPError('auth_failed', 'no', {}, 401);
    const fn = vi.fn().mockRejectedValue(err);
    await expect(retry(fn, { maxAttempts: 3, baseDelayMs: 0 })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 10.2: Run test, see it fail**

Run: `npx vitest run tests/unit/retry.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 10.3: Implement `src/utils/retry.ts`**

```ts
import { WPError } from './errors.js';

interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs?: number;
}

export function isRetryableError(err: unknown): boolean {
  if (!(err instanceof WPError)) return false;
  if (err.code === 'network' || err.code === 'timeout') return true;
  if (err.code === 'rate_limited') return true;
  if (err.httpStatus !== undefined && err.httpStatus >= 500) return true;
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffDelay(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  const exponential = baseDelayMs * 2 ** (attempt - 1);
  const capped = Math.min(exponential, maxDelayMs);
  const jitter = 1 + (Math.random() - 0.5) * 0.4; // ±20%
  return Math.floor(capped * jitter);
}

export async function retry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const maxDelayMs = opts.maxDelayMs ?? 30_000;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err) || attempt === opts.maxAttempts) {
        throw err;
      }
      if (opts.baseDelayMs > 0) {
        await delay(backoffDelay(attempt, opts.baseDelayMs, maxDelayMs));
      }
    }
  }
  throw lastErr;
}
```

- [ ] **Step 10.4: Run tests, see them pass**

Run: `npx vitest run tests/unit/retry.test.ts`
Expected: 8 passing tests.

- [ ] **Step 10.5: Commit**

```bash
git add src/utils/retry.ts tests/unit/retry.test.ts
git commit -m "feat(retry): exponential backoff with jitter for 429 / 5xx / network errors"
```

---

## Task 11: Rate limiter

**Files:**
- Create: `src/utils/rate-limiter.ts`

- [ ] **Step 11.1: Implement rate limiter**

```ts
// src/utils/rate-limiter.ts
import Bottleneck from 'bottleneck';

export function createRateLimiter(rps: number): Bottleneck {
  return new Bottleneck({
    reservoir: Math.max(rps * 10, 100),
    reservoirRefreshAmount: Math.max(rps * 10, 100),
    reservoirRefreshInterval: 10_000,
    maxConcurrent: 5,
    minTime: Math.floor(1000 / rps),
  });
}
```

- [ ] **Step 11.2: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 11.3: Commit**

```bash
git add src/utils/rate-limiter.ts
git commit -m "feat(rate-limiter): Bottleneck-based RPS limiter with burst capacity"
```

---

## Task 12: Audit log

**Files:**
- Create: `src/utils/audit.ts`

- [ ] **Step 12.1: Implement audit log**

```ts
// src/utils/audit.ts
import { mkdir, appendFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Logger } from './logger.js';

export interface AuditEntry {
  ts: string;
  tool: string;
  mode: string;
  params: Record<string, unknown>;
  result: { ok: boolean; data?: unknown; error?: unknown };
  duration_ms: number;
  request_id: string;
}

export class AuditLog {
  private initialized = false;

  constructor(
    private readonly path: string,
    private readonly logger: Logger
  ) {}

  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    try {
      await mkdir(dirname(this.path), { recursive: true });
      this.initialized = true;
    } catch (err) {
      this.logger.warn('Failed to create audit log directory', { path: this.path, err: String(err) });
    }
  }

  async write(entry: AuditEntry): Promise<void> {
    await this.ensureDir();
    try {
      await appendFile(this.path, JSON.stringify(entry) + '\n', 'utf-8');
    } catch (err) {
      this.logger.warn('Failed to write audit log entry', { path: this.path, err: String(err) });
    }
  }
}
```

- [ ] **Step 12.2: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 12.3: Commit**

```bash
git add src/utils/audit.ts
git commit -m "feat(audit): JSON-lines audit log for write operations"
```

---

## Task 13: WPClient

**Files:**
- Create: `src/wp-client.ts`

- [ ] **Step 13.1: Implement WPClient**

```ts
// src/wp-client.ts
import Bottleneck from 'bottleneck';
import type { AppConfig } from './config.js';
import { Logger } from './utils/logger.js';
import { ResponseCache } from './utils/cache.js';
import { ModeGuard } from './utils/mode-guard.js';
import { AuditLog } from './utils/audit.js';
import { createRateLimiter } from './utils/rate-limiter.js';
import { retry } from './utils/retry.js';
import { WPError, mapWPRestError } from './utils/errors.js';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  cache?: boolean;
  cacheInvalidatePrefixes?: string[];
}

export class WPClient {
  readonly logger: Logger;
  readonly cache: ResponseCache;
  readonly modeGuard: ModeGuard;
  readonly audit: AuditLog;
  private readonly limiter: Bottleneck;
  private readonly authHeader: string;

  constructor(public readonly config: AppConfig) {
    this.logger = new Logger(config.logLevel);
    this.cache = new ResponseCache({ ttlSeconds: config.cacheTtlSeconds, max: 500 });
    this.modeGuard = new ModeGuard(config.mode);
    this.audit = new AuditLog(config.auditLogPath, this.logger);
    this.limiter = createRateLimiter(config.rateLimitRps);
    const credentials = Buffer.from(`${config.wp.user}:${config.wp.appPassword}`).toString('base64');
    this.authHeader = `Basic ${credentials}`;
  }

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    const url = new URL(`${this.config.wp.url}/wp-json${path}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) url.searchParams.set(k, String(v));
      }
    }
    return url.toString();
  }

  async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const method = opts.method ?? 'GET';
    const query = opts.query ?? {};
    const useCache = method === 'GET' && opts.cache !== false;

    if (useCache) {
      const cached = this.cache.get<T>(`${method} ${path}`, query);
      if (cached !== undefined) {
        this.logger.debug('cache hit', { method, path });
        return cached;
      }
    }

    const url = this.buildUrl(path, query);
    const result = await this.limiter.schedule(() =>
      retry(() => this.doFetch<T>(url, method, opts.body), { maxAttempts: 3, baseDelayMs: 1000 })
    );

    if (useCache) {
      this.cache.set(`${method} ${path}`, query, result);
    }

    if (opts.cacheInvalidatePrefixes) {
      for (const prefix of opts.cacheInvalidatePrefixes) {
        this.cache.invalidate(prefix);
      }
    }

    return result;
  }

  private async doFetch<T>(url: string, method: string, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: this.authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'mcp-wordpress/0.1.0',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        throw new WPError('timeout', `Request timed out after ${this.config.timeoutMs}ms`);
      }
      throw new WPError('network', (err as Error).message);
    } finally {
      clearTimeout(timeoutId);
    }

    let bodyJson: unknown = null;
    const text = await response.text();
    if (text) {
      try {
        bodyJson = JSON.parse(text);
      } catch {
        bodyJson = { code: 'invalid_json', message: text.slice(0, 200) };
      }
    }

    if (!response.ok) {
      throw mapWPRestError(response.status, bodyJson as { code: string; message: string });
    }

    return bodyJson as T;
  }
}
```

- [ ] **Step 13.2: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 13.3: Commit**

```bash
git add src/wp-client.ts
git commit -m "feat(wp-client): HTTP client composing auth, rate limit, retry, cache, audit"
```

---

## Task 14: Tool framework

**Files:**
- Create: `src/tools/tool.ts`, `src/utils/zod-to-json-schema.ts`

- [ ] **Step 14.1: Create Zod-to-JSON-Schema converter (wrapper around `zod-to-json-schema`)**

We use the well-maintained `zod-to-json-schema` package to avoid depending on Zod internals. The wrapper enforces the exact shape the MCP SDK expects for `inputSchema`.

```ts
// src/utils/zod-to-json-schema.ts
import type { z } from 'zod';
import { zodToJsonSchema as convert } from 'zod-to-json-schema';

export interface McpInputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export function zodToJsonSchema(schema: z.ZodTypeAny): McpInputSchema {
  const json = convert(schema, { target: 'jsonSchema7', $refStrategy: 'none' }) as Record<
    string,
    unknown
  >;
  const properties = (json.properties as Record<string, unknown> | undefined) ?? {};
  const required = Array.isArray(json.required) ? (json.required as string[]) : undefined;
  const out: McpInputSchema = { type: 'object', properties };
  if (required && required.length > 0) out.required = required;
  if (typeof json.additionalProperties === 'boolean') {
    out.additionalProperties = json.additionalProperties;
  }
  return out;
}
```

- [ ] **Step 14.2: Create tool definition helper**

```ts
// src/tools/tool.ts
import { z } from 'zod';
import { performance } from 'node:perf_hooks';
import type { WPClient } from '../wp-client.js';
import type { ToolResponse, Toolset } from '../types.js';
import { newRequestId } from '../utils/request-id.js';
import { ok, failFromError } from '../utils/response.js';
import { zodToJsonSchema } from '../utils/zod-to-json-schema.js';
import { WPError } from '../utils/errors.js';

export interface ToolDefinition {
  name: string;
  description: string;
  toolset: Toolset;
  inputSchema: ReturnType<typeof zodToJsonSchema>;
  handler: (args: unknown) => Promise<ToolResponse<unknown>>;
}

interface DefineToolOptions<TInput extends z.ZodTypeAny, TOutput> {
  name: string;
  description: string;
  toolset: Toolset;
  schema: TInput;
  run: (input: z.infer<TInput>, ctx: { client: WPClient; requestId: string }) => Promise<TOutput>;
}

export function defineTool<TInput extends z.ZodTypeAny, TOutput>(
  client: WPClient,
  options: DefineToolOptions<TInput, TOutput>
): ToolDefinition {
  return {
    name: options.name,
    description: options.description,
    toolset: options.toolset,
    inputSchema: zodToJsonSchema(options.schema),
    handler: async (args: unknown): Promise<ToolResponse<unknown>> => {
      const requestId = newRequestId();
      const startedAt = performance.now();

      const parsed = options.schema.safeParse(args ?? {});
      if (!parsed.success) {
        return {
          ok: false,
          error: {
            code: 'validation',
            message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
            request_id: requestId,
            details: parsed.error.issues,
          },
        };
      }

      try {
        const data = await options.run(parsed.data, { client, requestId });
        const duration_ms = Math.round(performance.now() - startedAt);
        return ok(data, { request_id: requestId, duration_ms });
      } catch (err) {
        if (!(err instanceof WPError)) {
          client.logger.error('Unhandled error in tool', { tool: options.name, err: String(err) });
        }
        return failFromError(err, requestId);
      }
    },
  };
}
```

- [ ] **Step 14.3: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 14.4: Commit**

```bash
git add src/utils/zod-to-json-schema.ts src/tools/tool.ts
git commit -m "feat(tools): ToolDefinition factory with Zod validation, timing, error mapping"
```

---

## Task 15: Tool — `wp_health_check`

**Files:**
- Create: `src/tools/system/health-check.ts`, `src/tools/system/index.ts`
- Test: `tests/unit/tools/health-check.test.ts`

- [ ] **Step 15.1: Write failing test**

```ts
// tests/unit/tools/health-check.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { healthCheckTool } from '../../../src/tools/system/health-check.js';

function mockClient(getResult: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(getResult),
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    config: { wp: { url: 'https://example.com' }, mode: 'safe' },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_health_check', () => {
  it('returns ok with site info on success', async () => {
    const client = mockClient({
      name: 'Test Site',
      description: 'A test',
      url: 'https://example.com',
      home: 'https://example.com',
      gmt_offset: 0,
      timezone_string: 'UTC',
      namespaces: ['wp/v2', 'mcp/v1'],
      authentication: {},
    });
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({
        url: 'https://example.com',
        title: 'Test Site',
        rest_api: { reachable: true },
        bridge: { installed: true },
      });
    }
  });

  it('reports bridge not installed when mcp/v1 namespace missing', async () => {
    const client = mockClient({
      name: 'Test Site',
      url: 'https://example.com',
      namespaces: ['wp/v2'],
    });
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((result.data as { bridge: { installed: boolean } }).bridge.installed).toBe(false);
    }
  });

  it('returns auth_failed when request throws WPError', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = {
      request: vi.fn().mockRejectedValue(new WPError('auth_failed', 'no')),
      logger: { error: vi.fn() },
    } as unknown as WPClient;
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('auth_failed');
  });
});
```

- [ ] **Step 15.2: Run test, see it fail**

Run: `npx vitest run tests/unit/tools/health-check.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 15.3: Implement `src/tools/system/health-check.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z.object({}).strict();

interface WPRoot {
  name?: string;
  description?: string;
  url?: string;
  home?: string;
  gmt_offset?: number;
  timezone_string?: string;
  namespaces?: string[];
  authentication?: Record<string, unknown>;
}

export function healthCheckTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_health_check',
    description:
      'Verify connectivity, authentication, and capabilities of the configured WordPress site. Returns reachability, REST API namespaces, and whether the MCP Bridge companion plugin is installed.',
    toolset: 'system',
    schema: inputSchema,
    run: async (_input, { client }) => {
      const root = await client.request<WPRoot>('/');
      const namespaces = root.namespaces ?? [];
      return {
        url: root.url ?? client.config.wp.url,
        title: root.name ?? null,
        description: root.description ?? null,
        timezone: root.timezone_string ?? null,
        rest_api: {
          reachable: true,
          namespaces,
        },
        bridge: {
          installed: namespaces.includes('mcp/v1'),
        },
        seo_plugins: {
          yoast: namespaces.includes('yoast/v1'),
          rankmath: namespaces.includes('rankmath/v1'),
        },
      };
    },
  });
}
```

- [ ] **Step 15.4: Create `src/tools/system/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { healthCheckTool } from './health-check.js';

export function getSystemTools(client: WPClient): ToolDefinition[] {
  return [healthCheckTool(client)];
}
```

- [ ] **Step 15.5: Run tests, see them pass**

Run: `npx vitest run tests/unit/tools/health-check.test.ts`
Expected: 3 passing tests.

- [ ] **Step 15.6: Commit**

```bash
git add src/tools/system/ tests/unit/tools/health-check.test.ts
git commit -m "feat(tools/system): wp_health_check tool with bridge and SEO plugin detection"
```

---

## Task 16: Tool — `wp_posts_list`

**Files:**
- Create: `src/tools/posts/list.ts`, `src/tools/posts/index.ts`
- Test: `tests/unit/tools/posts-list.test.ts`

- [ ] **Step 16.1: Write failing test**

```ts
// tests/unit/tools/posts-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsListTool } from '../../../src/tools/posts/list.js';

const wpPostSample = {
  id: 123,
  date: '2026-06-01T10:00:00',
  date_gmt: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'hello',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=123',
  title: { rendered: 'Hello' },
  content: { rendered: '<p>Body</p>', protected: false },
  excerpt: { rendered: '<p>Body</p>', protected: false },
  author: 1,
  featured_media: 0,
  comment_status: 'open',
  ping_status: 'open',
  sticky: false,
  template: '',
  format: 'standard',
  meta: {},
  categories: [1],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_list', () => {
  it('returns list of normalized posts', async () => {
    const client = mockClient([wpPostSample]);
    const tool = postsListTool(client);
    const result = await tool.handler({ per_page: 10 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { posts: Array<{ id: number; title: string }> };
      expect(data.posts).toHaveLength(1);
      expect(data.posts[0]).toMatchObject({ id: 123, title: 'Hello', status: 'publish', slug: 'hello' });
    }
  });

  it('forwards filter params to WP REST', async () => {
    const client = mockClient([]);
    const tool = postsListTool(client);
    await tool.handler({
      status: 'draft',
      per_page: 5,
      search: 'foo',
      author: 7,
      categories: [1, 2],
      tags: [3],
    });
    const reqMock = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const callArgs = reqMock.mock.calls[0];
    expect(callArgs[0]).toBe('/wp/v2/posts');
    expect(callArgs[1].query).toMatchObject({
      status: 'draft',
      per_page: 5,
      search: 'foo',
      author: 7,
      categories: '1,2',
      tags: '3',
    });
  });

  it('rejects invalid status', async () => {
    const client = mockClient([]);
    const tool = postsListTool(client);
    const result = await tool.handler({ status: 'invalid-status' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('defaults per_page to 10 and clamps to 100', async () => {
    const client = mockClient([]);
    const tool = postsListTool(client);
    await tool.handler({});
    const reqMock = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(reqMock.mock.calls[0][1].query.per_page).toBe(10);

    await tool.handler({ per_page: 999 });
    const last = reqMock.mock.calls.at(-1) as [string, { query: { per_page: number } }];
    expect(last[1].query.per_page).toBe(100);
  });
});
```

- [ ] **Step 16.2: Run test, see it fail**

Run: `npx vitest run tests/unit/tools/posts-list.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 16.3: Implement `src/tools/posts/list.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    status: z.enum(['publish', 'future', 'draft', 'pending', 'private', 'any']).default('publish'),
    per_page: z.number().int().min(1).max(100).default(10),
    page: z.number().int().min(1).default(1),
    search: z.string().optional(),
    author: z.number().int().positive().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    orderby: z.enum(['date', 'modified', 'title', 'id', 'relevance']).default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
    after: z.string().datetime().optional(),
    before: z.string().datetime().optional(),
  })
  .strict();

interface WPPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  author: number;
  categories: number[];
  tags: number[];
  featured_media: number;
}

interface NormalizedPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  link: string;
  title: string;
  excerpt: string;
  author_id: number;
  category_ids: number[];
  tag_ids: number[];
  featured_media_id: number | null;
}

function normalize(post: WPPost): NormalizedPost {
  return {
    id: post.id,
    date: post.date,
    modified: post.modified,
    slug: post.slug,
    status: post.status,
    link: post.link,
    title: post.title?.rendered ?? '',
    excerpt: post.excerpt?.rendered ?? '',
    author_id: post.author,
    category_ids: post.categories ?? [],
    tag_ids: post.tags ?? [],
    featured_media_id: post.featured_media || null,
  };
}

export function postsListTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_list',
    description:
      'List blog posts with filters: status, search, author, categories, tags, date range, ordering. Returns normalized post summaries (id, title, excerpt, slug, status, dates, author, taxonomies). Use wp_posts_get to fetch full content.',
    toolset: 'posts',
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
      if (input.author) query.author = input.author;
      if (input.categories) query.categories = input.categories.join(',');
      if (input.tags) query.tags = input.tags.join(',');
      if (input.after) query.after = input.after;
      if (input.before) query.before = input.before;

      const posts = await client.request<WPPost[]>('/wp/v2/posts', { query });
      return {
        count: posts.length,
        page: input.page,
        per_page: input.per_page,
        posts: posts.map(normalize),
      };
    },
  });
}
```

- [ ] **Step 16.4: Create `src/tools/posts/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { postsListTool } from './list.js';

export function getPostsTools(client: WPClient): ToolDefinition[] {
  return [postsListTool(client)];
}
```

- [ ] **Step 16.5: Run tests, see them pass**

Run: `npx vitest run tests/unit/tools/posts-list.test.ts`
Expected: 4 passing tests.

- [ ] **Step 16.6: Commit**

```bash
git add src/tools/posts/ tests/unit/tools/posts-list.test.ts
git commit -m "feat(tools/posts): wp_posts_list with filters, pagination, and normalized output"
```

---

## Task 17: Tools index — toolset filtering and registration

**Files:**
- Create: `src/tools/index.ts`

- [ ] **Step 17.1: Implement tools index**

```ts
// src/tools/index.ts
import type { WPClient } from '../wp-client.js';
import type { ToolDefinition } from './tool.js';
import { getSystemTools } from './system/index.js';
import { getPostsTools } from './posts/index.js';

export function getAllTools(client: WPClient): ToolDefinition[] {
  const allowed = client.config.toolsets;
  const tools: ToolDefinition[] = [];

  if (allowed.has('system')) tools.push(...getSystemTools(client));
  if (allowed.has('posts')) tools.push(...getPostsTools(client));

  return tools;
}
```

- [ ] **Step 17.2: Build to verify**

Run: `npm run build`
Expected: no errors.

- [ ] **Step 17.3: Commit**

```bash
git add src/tools/index.ts
git commit -m "feat(tools): central registry with toolset filtering"
```

---

## Task 18: MCP server bootstrap

**Files:**
- Modify: `src/index.ts`

- [ ] **Step 18.1: Replace placeholder with full bootstrap**

```ts
#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { loadConfig, ConfigError } from './config.js';
import { WPClient } from './wp-client.js';
import { getAllTools } from './tools/index.js';

function printConfigHelpAndExit(message: string): never {
  process.stderr.write(`\n${message}\n\n`);
  process.stderr.write('Set the required environment variables in your Claude Desktop config:\n');
  process.stderr.write(`{
  "mcpServers": {
    "wordpress": {
      "command": "npx",
      "args": ["-y", "@iamsamuelfraga/mcp-wordpress"],
      "env": {
        "WP_URL": "https://your-site.com",
        "WP_USER": "your_admin_username",
        "WP_APP_PASSWORD": "xxxx xxxx xxxx xxxx xxxx xxxx"
      }
    }
  }
}
`);
  process.stderr.write('\nGet an Application Password from WP Admin → Users → Your Profile → Application Passwords.\n');
  process.exit(1);
}

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) printConfigHelpAndExit(err.message);
    throw err;
  }

  const client = new WPClient(config);
  client.logger.info('mcp-wordpress starting', {
    url: config.wp.url,
    user: config.wp.user,
    mode: config.mode,
    toolsets: Array.from(config.toolsets),
  });

  const tools = getAllTools(client);
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  const server = new Server(
    { name: 'mcp-wordpress', version: '0.1.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, () => {
    return {
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = toolsByName.get(request.params.name);
    if (!tool) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: { code: 'not_found', message: `Unknown tool: ${request.params.name}` } }) }],
        isError: true,
      };
    }
    const result = await tool.handler(request.params.arguments ?? {});
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      isError: !result.ok,
    };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  client.logger.info('mcp-wordpress ready', { tools: tools.length });
}

main().catch((err) => {
  process.stderr.write(`Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
```

- [ ] **Step 18.2: Build**

Run: `npm run build`
Expected: no errors. `dist/index.js` is the executable entry point.

- [ ] **Step 18.3: Smoke test — server starts and lists tools**

Create a temporary test runner. Run:

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/tmp/mcp-stderr.log | head -c 500
```

Expected: a JSON-RPC response on stdout containing `"tools":[...]` with at least `wp_health_check` and `wp_posts_list`. `/tmp/mcp-stderr.log` contains startup logs.

- [ ] **Step 18.4: Commit**

```bash
git add src/index.ts
git commit -m "feat(server): MCP stdio server bootstrap with tool registration and routing"
```

---

## Task 19: Run full test + lint + type-check baseline

- [ ] **Step 19.1: Run all unit tests**

Run: `npm test`
Expected: all tests pass. Coverage report shows thresholds met (lines ≥80%, functions ≥80%, branches ≥75%).

- [ ] **Step 19.2: Run lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 19.3: Run type-check**

Run: `npm run type-check`
Expected: no errors.

- [ ] **Step 19.4: Run format check**

Run: `npm run format:check`
Expected: all files conform. If not, run `npm run format` to fix, then commit.

- [ ] **Step 19.5: Commit any format fixes**

```bash
git diff --quiet || (git add -A && git commit -m "chore: prettier formatting")
```

---

## Task 20: Docker WordPress for integration testing

**Files:**
- Create: `docker-compose.test.yml`, `tests/integration/setup.ts`, `tests/integration/wp-seed.sh`

- [ ] **Step 20.1: Create `docker-compose.test.yml`**

```yaml
services:
  wp-db:
    image: mysql:8
    environment:
      MYSQL_DATABASE: wordpress
      MYSQL_USER: wordpress
      MYSQL_PASSWORD: wordpress
      MYSQL_ROOT_PASSWORD: rootpass
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-uroot", "-prootpass"]
      interval: 5s
      timeout: 5s
      retries: 20

  wp:
    image: wordpress:6.5-apache
    depends_on:
      wp-db:
        condition: service_healthy
    environment:
      WORDPRESS_DB_HOST: wp-db:3306
      WORDPRESS_DB_USER: wordpress
      WORDPRESS_DB_PASSWORD: wordpress
      WORDPRESS_DB_NAME: wordpress
    ports:
      - "8080:80"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost/wp-login.php"]
      interval: 5s
      timeout: 5s
      retries: 30

  wp-cli:
    image: wordpress:cli
    depends_on:
      wp:
        condition: service_healthy
    user: "33"
    volumes_from:
      - wp
    environment:
      WORDPRESS_DB_HOST: wp-db:3306
      WORDPRESS_DB_USER: wordpress
      WORDPRESS_DB_PASSWORD: wordpress
      WORDPRESS_DB_NAME: wordpress
```

- [ ] **Step 20.2: Create seed script `tests/integration/wp-seed.sh`**

```bash
#!/usr/bin/env bash
set -euo pipefail

WP_URL="${WP_URL:-http://localhost:8080}"
WP_ADMIN_USER="${WP_ADMIN_USER:-admin}"
WP_ADMIN_PASS="${WP_ADMIN_PASS:-admin}"
WP_ADMIN_EMAIL="${WP_ADMIN_EMAIL:-admin@example.com}"

echo "Waiting for WP to be reachable at $WP_URL..."
for i in {1..60}; do
  if curl -sf "$WP_URL/wp-login.php" > /dev/null; then break; fi
  sleep 1
done

# Install WordPress core (idempotent)
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp core install \
    --url="$WP_URL" \
    --title="MCP Test Site" \
    --admin_user="$WP_ADMIN_USER" \
    --admin_password="$WP_ADMIN_PASS" \
    --admin_email="$WP_ADMIN_EMAIL" \
    --skip-email || true

# Set permalinks to /%postname%/ so REST routes work
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp rewrite structure '/%postname%/' --hard

# Create an Application Password and emit it on stdout (JSON line)
docker compose -f docker-compose.test.yml run --rm wp-cli \
  wp user application-password create "$WP_ADMIN_USER" "mcp-integration-test" --porcelain
```

- [ ] **Step 20.3: Make it executable**

Run: `chmod +x tests/integration/wp-seed.sh`

- [ ] **Step 20.4: Commit**

```bash
git add docker-compose.test.yml tests/integration/wp-seed.sh
git commit -m "test(integration): docker-compose with WP 6.5 + MySQL + seed script"
```

---

## Task 21: Integration test — health check against real WP

**Files:**
- Create: `tests/integration/health.test.ts`, `vitest.integration.config.ts`

- [ ] **Step 21.1: Create dedicated vitest config for integration**

```ts
// vitest.integration.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
```

- [ ] **Step 21.2: Update `package.json` integration script**

Modify `package.json` scripts:

```json
    "test:integration": "vitest run --config vitest.integration.config.ts",
```

- [ ] **Step 21.3: Write integration test**

```ts
// tests/integration/health.test.ts
import { describe, it, expect, beforeAll } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { WPClient } from '../../src/wp-client.js';
import { healthCheckTool } from '../../src/tools/system/health-check.js';
import { postsListTool } from '../../src/tools/posts/list.js';

describe('integration: health + posts list against real WP', () => {
  let client: WPClient;

  beforeAll(() => {
    const required = ['WP_URL', 'WP_USER', 'WP_APP_PASSWORD'];
    for (const k of required) {
      if (!process.env[k]) {
        throw new Error(`Set ${k} before running integration tests. See tests/integration/wp-seed.sh.`);
      }
    }
    const cfg = loadConfig();
    client = new WPClient(cfg);
  });

  it('wp_health_check connects and reports REST API', async () => {
    const result = await healthCheckTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        rest_api: { reachable: boolean; namespaces: string[] };
        title: string | null;
      };
      expect(data.rest_api.reachable).toBe(true);
      expect(data.rest_api.namespaces).toContain('wp/v2');
      expect(data.title).toBeTruthy();
    }
  });

  it('wp_posts_list returns posts (may be empty on a fresh install)', async () => {
    const result = await postsListTool(client).handler({ per_page: 5 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { posts: unknown[]; count: number };
      expect(Array.isArray(data.posts)).toBe(true);
      expect(data.count).toBeGreaterThanOrEqual(0);
    }
  });
});
```

- [ ] **Step 21.4: Document the test runbook in README**

Append to `README.md`:

````markdown

## Integration tests (Docker)

```bash
# 1. Start the Dockerized WordPress
docker compose -f docker-compose.test.yml up -d

# 2. Seed WP and capture an Application Password (printed on stdout)
APP_PASSWORD=$(./tests/integration/wp-seed.sh)

# 3. Run integration tests
WP_URL=http://localhost:8080 \
WP_USER=admin \
WP_APP_PASSWORD="$APP_PASSWORD" \
npm run test:integration

# 4. Tear down
docker compose -f docker-compose.test.yml down -v
```
````

- [ ] **Step 21.5: Run the integration test stack end-to-end (manual verification)**

Run, in order:
```bash
docker compose -f docker-compose.test.yml up -d
sleep 30  # give Apache time to bind
APP_PASSWORD=$(./tests/integration/wp-seed.sh | tail -1)
WP_URL=http://localhost:8080 WP_USER=admin WP_APP_PASSWORD="$APP_PASSWORD" npm run test:integration
docker compose -f docker-compose.test.yml down -v
```

Expected: 2 integration tests pass.

- [ ] **Step 21.6: Commit**

```bash
git add vitest.integration.config.ts tests/integration/health.test.ts package.json README.md
git commit -m "test(integration): health check and posts list against Dockerized WP 6.5"
```

---

## Task 22: README polish + .env.example + claude_desktop_config.json sample

**Files:**
- Modify: `README.md`
- Create: `.env.example`, `docs/claude-desktop-config.example.json`

- [ ] **Step 22.1: Create `.env.example`**

```
# Required
WP_URL=https://your-wordpress-site.com
WP_USER=your_admin_username
WP_APP_PASSWORD=xxxx xxxx xxxx xxxx xxxx xxxx

# Optional (defaults shown)
MODE=safe
# TOOLSETS=posts,system
# RATE_LIMIT_RPS=10
# CACHE_TTL_SECONDS=300
# LOG_LEVEL=info
# SEO_PROVIDER=auto
# TIMEOUT_MS=30000
# AUDIT_LOG_PATH=~/.local/state/mcp-wordpress/audit.log
```

- [ ] **Step 22.2: Create `docs/claude-desktop-config.example.json`**

```json
{
  "mcpServers": {
    "wordpress": {
      "command": "npx",
      "args": ["-y", "@iamsamuelfraga/mcp-wordpress"],
      "env": {
        "WP_URL": "https://your-site.com",
        "WP_USER": "your_admin_username",
        "WP_APP_PASSWORD": "xxxx xxxx xxxx xxxx xxxx xxxx",
        "MODE": "safe"
      }
    }
  }
}
```

- [ ] **Step 22.3: Replace `README.md` with v0.1 content**

```markdown
# mcp-wordpress

> Model Context Protocol server for WordPress — content, SEO and marketing automation

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node Version](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org)

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives Claude (or any MCP-compatible LLM) direct access to a self-hosted WordPress site over its REST API.

**Status:** v0.1 — early development. Read-only foundation working. Write tools, SEO tools, and the companion plugin land in subsequent releases.

## v0.1 — what works today

- `wp_health_check` — verify connectivity, detect REST namespaces, detect MCP Bridge and SEO plugins
- `wp_posts_list` — list posts with filters (status, search, author, categories, tags, date range, ordering, pagination)

## Architecture

- TypeScript / Node ≥22, ESM modules
- `@modelcontextprotocol/sdk` over stdio transport
- Application Password authentication (native since WP 5.6)
- Rate limiting (Bottleneck), retry with exponential backoff, in-memory LRU+TTL cache
- Three operational modes: `read-only` / `safe` (default) / `full`
- Audit log of all write operations

See `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` for the full design.

## Installation

```bash
npm install -g @iamsamuelfraga/mcp-wordpress
```

Or via `npx` (no installation):

```bash
npx -y @iamsamuelfraga/mcp-wordpress
```

## Setup

### 1. Create an Application Password in WordPress

Go to **WP Admin → Users → Your Profile → Application Passwords**. Enter a name (e.g., "Claude MCP") and click "Add New Application Password". Copy the 24-character password (formatted as 6 groups of 4 characters).

### 2. Configure Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS):

```json
{
  "mcpServers": {
    "wordpress": {
      "command": "npx",
      "args": ["-y", "@iamsamuelfraga/mcp-wordpress"],
      "env": {
        "WP_URL": "https://your-site.com",
        "WP_USER": "your_admin_username",
        "WP_APP_PASSWORD": "xxxx xxxx xxxx xxxx xxxx xxxx",
        "MODE": "safe"
      }
    }
  }
}
```

Restart Claude Desktop.

### 3. Verify

In Claude, ask: *"Run a health check on my WordPress site."* — you should see your site title, the detected REST namespaces, and whether SEO plugins are present.

## Configuration

All settings via environment variables:

| Variable | Required | Default | Description |
|---|---|---|---|
| `WP_URL` | yes | — | Base URL of your WordPress site |
| `WP_USER` | yes | — | WordPress username |
| `WP_APP_PASSWORD` | yes | — | Application Password (24 chars, with or without spaces) |
| `MODE` | no | `safe` | `read-only` \| `safe` \| `full` |
| `TOOLSETS` | no | all | Comma-separated: `posts,pages,media,taxonomies,search,seo,bulk,system` |
| `RATE_LIMIT_RPS` | no | `10` | Requests per second cap |
| `CACHE_TTL_SECONDS` | no | `300` | In-memory cache TTL |
| `LOG_LEVEL` | no | `info` | `debug` \| `info` \| `warn` \| `error` |
| `SEO_PROVIDER` | no | `auto` | `auto` \| `bridge` \| `yoast` \| `rankmath` \| `null` |
| `TIMEOUT_MS` | no | `30000` | Per-request timeout |
| `AUDIT_LOG_PATH` | no | `~/.local/state/mcp-wordpress/audit.log` | Where write ops are logged |

## Development

```bash
git clone https://github.com/iamsamuelfraga/mcp-wordpress.git
cd mcp-wordpress
npm install
npm run build
npm test
```

## Integration tests (Docker)

```bash
# 1. Start the Dockerized WordPress
docker compose -f docker-compose.test.yml up -d

# 2. Seed WP and capture an Application Password (printed on stdout)
APP_PASSWORD=$(./tests/integration/wp-seed.sh)

# 3. Run integration tests
WP_URL=http://localhost:8080 \
WP_USER=admin \
WP_APP_PASSWORD="$APP_PASSWORD" \
npm run test:integration

# 4. Tear down
docker compose -f docker-compose.test.yml down -v
```

## License

MIT © 2026 Samuel Fraga
```

- [ ] **Step 22.4: Commit**

```bash
git add README.md .env.example docs/claude-desktop-config.example.json
git commit -m "docs: v0.1 README with setup, config table, and integration test runbook"
```

---

## Task 23: Tag v0.1.0-foundation

- [ ] **Step 23.1: Run full QA gate**

Run all in order:
```bash
npm run lint
npm run type-check
npm test
npm run build
```

Expected: all clean.

- [ ] **Step 23.2: Tag the milestone**

```bash
git tag -a v0.1.0-foundation -m "Foundation milestone: WPClient infra + wp_health_check + wp_posts_list"
git tag --list
```

- [ ] **Step 23.3: Verify the binary works end-to-end**

```bash
WP_URL=https://example.com \
WP_USER=admin \
WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | python3 -c "import sys, json; d=json.load(sys.stdin); print('tools:', [t['name'] for t in d['result']['tools']])"
```

Expected: `tools: ['wp_health_check', 'wp_posts_list']`

---

## Done with Plan 1

At this point you have:
- A working npm-publishable MCP server
- Full infra (config, logger, errors, audit, rate limit, retry, cache, mode guard, tool framework)
- 2 working tools: `wp_health_check` and `wp_posts_list`
- Unit tests with coverage thresholds enforced
- Integration tests against a Dockerized WP 6.5
- README, env example, claude-desktop config sample
- Git tag `v0.1.0-foundation`

## Roadmap of follow-up plans

| Plan | Scope | Estimated tasks |
|---|---|---|
| **Plan 2** | Write tools: posts (create/update/publish/schedule/delete/get/get_revisions), pages CRUD, media (upload/list/set_alt_text/delete), taxonomies (categories/tags/assign), search | ~25 tasks |
| **Plan 3** | Companion PHP plugin: bootstrap, REST controller, head injection, SEO meta storage, capabilities probe | ~15 tasks |
| **Plan 4** | SEO Provider abstraction + `wp_seo_*` tools (get_meta, set_meta, detect_provider) + Yoast and RankMath adapters | ~12 tasks |
| **Plan 5** | Analyzers + `wp_seo_analyze_post`, `wp_seo_suggest_internal_links` (readability, keywords, headings, internal links) | ~15 tasks |
| **Plan 6** | Bulk operations (`wp_bulk_find_replace`, `wp_bulk_update_seo`) with dry-run and confirm tokens | ~8 tasks |
| **Plan 7** | `wp_get_site_info`, `wp_detect_page_builder`, semantic-release CI/CD, WP.org plugin submission, v1.0 release | ~10 tasks |
