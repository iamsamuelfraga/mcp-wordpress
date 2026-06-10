import { describe, it, expect, vi } from 'vitest';
import { commentsListTool } from '../../../src/tools/comments/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 10,
  post: 5,
  parent: 0,
  author: 2,
  author_name: 'Alice',
  author_url: 'https://alice.com',
  date: '2026-06-01T10:00:00',
  content: { rendered: '<p>Nice post</p>' },
  status: 'approved',
  type: 'comment',
  link: 'https://example.com/post-5#comment-10',
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, unknown> };
}

describe('wp_comments_list', () => {
  it('returns normalized comments', async () => {
    const client = mockClient([sample]);
    const result = await commentsListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { comments: Array<{ id: number; status: string }> };
      expect(data.comments[0]).toMatchObject({ id: 10, status: 'approved' });
    }
  });

  it('filters by post and status', async () => {
    const client = mockClient([]);
    await commentsListTool(client).handler({ post: 5, status: 'hold' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments');
    expect(call[1].query).toMatchObject({ post: 5, status: 'hold' });
  });

  it('rejects invalid status', async () => {
    const client = mockClient([]);
    const result = await commentsListTool(client).handler({ status: 'bogus' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read tier', async () => {
    const client = mockClient([]);
    await commentsListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
