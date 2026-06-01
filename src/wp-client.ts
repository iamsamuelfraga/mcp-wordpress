// src/wp-client.ts
import type Bottleneck from 'bottleneck';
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
    const credentials = Buffer.from(`${config.wp.user}:${config.wp.appPassword}`).toString(
      'base64'
    );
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
      const init: RequestInit = {
        method,
        headers: {
          Authorization: this.authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'mcp-wordpress/0.1.0',
        },
        signal: controller.signal,
      };
      if (body !== undefined) init.body = JSON.stringify(body);
      response = await fetch(url, init);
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
