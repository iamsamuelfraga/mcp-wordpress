import { describe, it, expect, vi } from 'vitest';
import { postsRestoreRevisionTool } from '../../../src/tools/posts/restore-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const revision = {
  id: 101,
  parent: 100,
  date: '',
  modified: '',
  slug: '100-rev1',
  author: 1,
  title: { rendered: 'V1', raw: 'V1' },
  excerpt: { rendered: 'ex1', raw: 'ex1' },
  content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' },
};
const updated = {
  id: 100,
  title: { rendered: 'V1' },
  content: { rendered: '<p>v1</p>', protected: false },
  status: 'publish',
};

function mockClient(): WPClient {
  return {
    request: vi.fn((path: string, opts?: { method?: string }) => {
      if (path.includes('/revisions/')) return Promise.resolve(revision);
      if (opts?.method === 'POST') return Promise.resolve(updated);
      return Promise.resolve(null);
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method?: string; body?: Record<string, unknown> };
}

describe('wp_posts_restore_revision', () => {
  it('restores the revision content to the parent post', async () => {
    const client = mockClient();
    const result = await postsRestoreRevisionTool(client).handler({
      post_id: 100,
      revision_id: 101,
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    // call 1: GET revision; call 2: POST update parent
    const updateCall = req.mock.calls[1] as unknown as RequestCall;
    expect(updateCall[0]).toBe('/wp/v2/posts/100');
    expect(updateCall[1].method).toBe('POST');
    expect(updateCall[1].body).toMatchObject({ title: 'V1' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await postsRestoreRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await postsRestoreRevisionTool(client).handler({ post_id: 100, revision_id: 101 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe(
      'wp_posts_restore_revision'
    );
  });
});
