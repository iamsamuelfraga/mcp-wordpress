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
  private cache: LRUCache<string, NonNullable<unknown>> | null;

  constructor(options: CacheOptions) {
    if (options.ttlSeconds <= 0) {
      this.cache = null;
      return;
    }
    this.cache = new LRUCache<string, NonNullable<unknown>>({
      max: options.max,
      ttl: options.ttlSeconds * 1000,
      // Use Date as the time source so vitest fake timers (which fake Date) can drive TTL expiry in tests.
      // lru-cache v11 defaults to performance.now() at module load, which fake timers cannot intercept.
      perf: Date,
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
    this.cache.set(this.key(path, params), value as NonNullable<unknown>);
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
