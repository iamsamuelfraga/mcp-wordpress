import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsRevisionsTool } from '../../../src/tools/posts/revisions.js';

const revisionsSample = [
  {
    id: 101,
    parent: 100,
    date: '2026-06-01T11:30:00',
    modified: '2026-06-01T11:30:00',
    author: 1,
    title: { rendered: 'Updated Title' },
    excerpt: { rendered: '' },
    content: { rendered: '<p>v2</p>', protected: false },
    slug: '100-revision-v1',
  },
  {
    id: 102,
    parent: 100,
    date: '2026-06-01T11:45:00',
    modified: '2026-06-01T11:45:00',
    author: 1,
    title: { rendered: 'Updated Title v2' },
    excerpt: { rendered: '' },
    content: { rendered: '<p>v3</p>', protected: false },
    slug: '100-revision-v2',
  },
];

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get_revisions', () => {
  it('returns list of revisions for a post', async () => {
    const client = mockClient(revisionsSample);
    const result = await postsRevisionsTool(client).handler({ post_id: 100 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { count: number; revisions: Array<{ id: number }> };
      expect(data.count).toBe(2);
      expect(data.revisions[0].id).toBe(101);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/100/revisions');
  });

  it('requires read tier only', async () => {
    const client = mockClient(revisionsSample);
    await postsRevisionsTool(client).handler({ post_id: 100 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
