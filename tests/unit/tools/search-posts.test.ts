import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { searchPostsTool } from '../../../src/tools/search/posts.js';

const sampleHits = [
  { id: 100, title: 'Hello', url: 'https://example.com/?p=100', type: 'post', subtype: 'post' },
  { id: 101, title: 'About', url: 'https://example.com/about/', type: 'post', subtype: 'page' },
];

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_search_posts', () => {
  it('returns hits with id/title/url/type', async () => {
    const client = mockClient(sampleHits);
    const result = await searchPostsTool(client).handler({ query: 'hello' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { hits: Array<{ id: number; title: string }>; count: number };
      expect(data.count).toBe(2);
      expect(data.hits[0]).toMatchObject({ id: 100, title: 'Hello' });
    }
  });

  it('forwards search query and type filter', async () => {
    const client = mockClient([]);
    await searchPostsTool(client).handler({ query: 'foo', type: 'post' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/search');
    expect(call[1].query).toMatchObject({ search: 'foo', type: 'post' });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await searchPostsTool(client).handler({ query: 'x', per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });

  it('rejects empty query', async () => {
    const client = mockClient([]);
    const result = await searchPostsTool(client).handler({ query: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
