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
    const fn = vi
      .fn()
      .mockRejectedValueOnce(err)
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce('ok');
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
