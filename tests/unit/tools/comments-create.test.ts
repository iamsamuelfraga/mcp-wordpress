import { describe, it, expect, vi } from 'vitest';
import { commentsCreateTool } from '../../../src/tools/comments/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = {
  id: 99,
  post: 5,
  parent: 0,
  author: 0,
  author_name: 'Guest',
  author_url: '',
  date: '2026-06-01T10:00:00',
  content: { rendered: '<p>Hi</p>' },
  status: 'hold',
  type: 'comment',
  link: 'https://x.com',
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(created),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown> };
}

describe('wp_comments_create', () => {
  it('creates a comment', async () => {
    const client = mockClient();
    const result = await commentsCreateTool(client).handler({
      post: 5,
      content: 'Hi',
      author_name: 'Guest',
      author_email: 'g@x.com',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ post: 5, content: 'Hi' });
  });

  it('supports replying via parent', async () => {
    const client = mockClient();
    await commentsCreateTool(client).handler({
      post: 5,
      content: 'Reply',
      parent: 10,
      author_name: 'X',
      author_email: 'x@x.com',
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ parent: 10 });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await commentsCreateTool(client).handler({
      post: 5,
      content: 'Hi',
      author_name: 'X',
      author_email: 'x@x.com',
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty content', async () => {
    const client = mockClient();
    const result = await commentsCreateTool(client).handler({
      post: 5,
      content: '',
      author_name: 'X',
      author_email: 'x@x.com',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
