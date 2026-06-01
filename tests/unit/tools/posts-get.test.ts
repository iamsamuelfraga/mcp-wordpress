import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsGetTool } from '../../../src/tools/posts/get.js';

const sample = {
  id: 42,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'hello',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=42',
  title: { rendered: 'Hello', raw: 'Hello' },
  content: { rendered: '<p>Body</p>', raw: '<p>Body</p>', protected: false },
  excerpt: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [1],
  tags: [],
};

function mockClient(result: unknown, throws?: unknown): WPClient {
  return {
    request: throws
      ? vi.fn().mockRejectedValue(throws)
      : vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get', () => {
  it('returns normalized post with content', async () => {
    const client = mockClient(sample);
    const result = await postsGetTool(client).handler({ id: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; title: string; content: string };
      expect(data.id).toBe(42);
      expect(data.title).toBe('Hello');
      expect(data.content).toContain('<p>Body</p>');
    }
  });

  it('calls REST with context=edit by default (for raw fields)', async () => {
    const client = mockClient(sample);
    await postsGetTool(client).handler({ id: 42 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as [string, { query: Record<string, unknown> }];
    expect(call[0]).toBe('/wp/v2/posts/42');
    expect(call[1].query).toMatchObject({ context: 'edit' });
  });

  it('supports context=view explicitly', async () => {
    const client = mockClient(sample);
    await postsGetTool(client).handler({ id: 42, context: 'view' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as [string, { query: Record<string, unknown> }];
    expect(call[1].query).toMatchObject({ context: 'view' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(sample);
    const result = await postsGetTool(client).handler({ id: 'forty-two' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('returns not_found error when WP REST returns 404', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no such post', {}, 404));
    const result = await postsGetTool(client).handler({ id: 999 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('not_found');
  });
});
