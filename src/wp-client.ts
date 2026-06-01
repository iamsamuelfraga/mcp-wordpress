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
import type { SEOProvider } from './seo/provider.js';
import { createSEOProvider } from './seo/factory.js';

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
  private _seoProvider: SEOProvider | undefined;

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

  async getSeoProvider(): Promise<SEOProvider> {
    if (!this._seoProvider) {
      this._seoProvider = await createSEOProvider(this, this.config);
    }
    return this._seoProvider;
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

  /**
   * Send a binary body (e.g., media upload). Bypasses the JSON serialization path of `request()`.
   * Uses Content-Type and Content-Disposition headers per the WP REST media endpoint contract.
   * Still goes through rate limiter, retry (retryable errors only), and audit/cache invalidation hooks.
   */
  async requestBinary<T>(
    path: string,
    opts: {
      method: 'POST' | 'PUT';
      bytes: Uint8Array;
      filename: string;
      mimeType: string;
      query?: Record<string, string | number | boolean | undefined>;
      cacheInvalidatePrefixes?: string[];
    }
  ): Promise<T> {
    const url = this.buildUrl(path, opts.query);
    const result = await this.limiter.schedule(() =>
      retry(() => this.doBinaryFetch<T>(url, opts), { maxAttempts: 3, baseDelayMs: 1000 })
    );
    if (opts.cacheInvalidatePrefixes) {
      for (const prefix of opts.cacheInvalidatePrefixes) {
        this.cache.invalidate(prefix);
      }
    }
    return result;
  }

  private async doBinaryFetch<T>(
    url: string,
    opts: {
      method: 'POST' | 'PUT';
      bytes: Uint8Array;
      filename: string;
      mimeType: string;
    }
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method: opts.method,
        headers: {
          Authorization: this.authHeader,
          'Content-Type': opts.mimeType,
          'Content-Disposition': `attachment; filename="${opts.filename.replace(/"/g, '\\"')}"`,
          Accept: 'application/json',
          'User-Agent': 'mcp-wordpress/0.1.0',
        },
        body: opts.bytes,
        signal: controller.signal,
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        throw new WPError('timeout', `Binary upload timed out after ${this.config.timeoutMs}ms`);
      }
      throw new WPError('network', (err as Error).message);
    } finally {
      clearTimeout(timeoutId);
    }

    const text = await response.text();
    let bodyJson: unknown = null;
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
