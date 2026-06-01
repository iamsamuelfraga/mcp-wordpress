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
