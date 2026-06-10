import { describe, it, expect, vi } from 'vitest';
import { commentsGetTool } from '../../../src/tools/comments/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 10,
  post: 5,
  parent: 0,
  author: 2,
  author_name: 'Alice',
  author_email: 'alice@x.com',
  author_url: 'https://alice.com',
  date: '2026-06-01T10:00:00',
  content: { rendered: '<p>Hi</p>', raw: 'Hi' },
  status: 'approved',
  type: 'comment',
  link: 'https://x.com/p5#c10',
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

describe('wp_comments_get', () => {
  it('returns normalized comment with content', async () => {
    const client = mockClient(sample);
    const result = await commentsGetTool(client).handler({ id: 10 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string; author_email: string };
      expect(data.id).toBe(10);
      expect(data.content).toContain('Hi');
      expect(data.author_email).toBe('alice@x.com');
    }
  });

  it('calls correct endpoint with context=edit', async () => {
    const client = mockClient(sample);
    await commentsGetTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].query).toMatchObject({ context: 'edit' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(sample);
    const result = await commentsGetTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
