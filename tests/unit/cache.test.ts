import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ResponseCache } from '../../src/utils/cache.js';

describe('ResponseCache', () => {
  beforeEach(() =>
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    })
  );

  it('returns undefined for missing key', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    expect(c.get('GET /x', {})).toBeUndefined();
  });

  it('stores and retrieves a value', () => {
    const c = new ResponseCache({ ttlSeconds: 60, max: 100 });
    c.set('GET /x', { a: 1 }, { foo: 'bar' });
    expect(c.get('GET /x', { a: 1 })).toEqual({ foo: 'bar' });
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
