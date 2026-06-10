import { describe, it, expect, vi } from 'vitest';
import { commentsUpdateTool } from '../../../src/tools/comments/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 10,
  post: 5,
  parent: 0,
  author: 2,
  author_name: 'A',
  author_url: '',
  date: '2026-06-01',
  content: { rendered: 'updated' },
  status: 'approved',
  type: 'comment',
  link: '',
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(updated),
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

describe('wp_comments_update', () => {
  it('approves a comment', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'approved' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ status: 'approved' });
  });

  it('updates content', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, content: 'New text' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ content: 'New text' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'spam' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await commentsUpdateTool(client).handler({ id: 10, status: 'hold' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_comments_update');
  });

  it('rejects when no field provided besides id', async () => {
    const client = mockClient();
    const result = await commentsUpdateTool(client).handler({ id: 10 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
