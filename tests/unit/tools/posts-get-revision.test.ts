import { describe, it, expect, vi } from 'vitest';
import { postsGetRevisionTool } from '../../../src/tools/posts/get-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 101,
  parent: 100,
  date: '',
  modified: '',
  slug: '100-rev1',
  author: 1,
  title: { rendered: 'V1' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_posts_get_revision', () => {
  it('returns revision with content', async () => {
    const client = mockClient();
    const result = await postsGetRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.content).toContain('v1');
    }
  });

  it('calls /wp/v2/posts/100/revisions/101', async () => {
    const client = mockClient();
    await postsGetRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/posts/100/revisions/101');
  });
});
