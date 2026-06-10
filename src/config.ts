import { z } from 'zod';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const VALID_TOOLSETS = [
  'posts',
  'pages',
  'media',
  'taxonomies',
  'search',
  'seo',
  'bulk',
  'system',
  'comments',
  'users',
  'discovery',
  'cpt',
  'blocks',
  'batch',
] as const;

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
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new ConfigError(`Invalid configuration:\n${issues}`);
  }
  const raw = parsed.data;

  let toolsets: Set<string>;
  if (raw.TOOLSETS) {
    const requested = raw.TOOLSETS.split(',')
      .map((t) => t.trim())
      .filter(Boolean);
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
