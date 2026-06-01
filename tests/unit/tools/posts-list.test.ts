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
      expect(data.posts[0]).toMatchObject({
        id: 123,
        title: 'Hello',
        status: 'publish',
        slug: 'hello',
      });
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
    const callArgs = reqMock.mock.calls[0] as [string, { query: Record<string, unknown> }];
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
    const firstCall = reqMock.mock.calls[0] as [string, { query: { per_page: number } }];
    expect(firstCall[1].query.per_page).toBe(10);

    await tool.handler({ per_page: 999 });
    const last = reqMock.mock.calls.at(-1) as [string, { query: { per_page: number } }];
    expect(last[1].query.per_page).toBe(100);
  });
});
