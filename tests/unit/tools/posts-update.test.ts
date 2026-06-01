import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsUpdateTool } from '../../../src/tools/posts/update.js';

interface RequestCall {
  0: string;
  1: {
    method?: string;
    body?: Record<string, unknown>;
    query?: Record<string, unknown>;
    cacheInvalidatePrefixes?: string[];
  };
}

interface AuditEntry {
  tool: string;
}

const updatedSample = {
  id: 50,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'updated',
  status: 'draft',
  type: 'post',
  link: 'https://example.com/?p=50',
  title: { rendered: 'Updated Title' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Updated</p>', protected: false },
  author: 1,
  featured_media: 0,
  categories: [],
  tags: [],
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_update', () => {
  it('partial update: only title', async () => {
    const client = mockClient(updatedSample);
    const result = await postsUpdateTool(client).handler({ id: 50, title: 'Updated Title' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts/50');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ title: 'Updated Title' });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('also requires publish tier when status changes to publish', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    const calls = modeGuard.require.mock.calls.map((c) => c[0] as string);
    expect(calls).toContain('publish');
  });

  it('invalidates the post and posts list cache', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    const prefixes = call[1].cacheInvalidatePrefixes ?? [];
    expect(prefixes).toContain('/wp/v2/posts');
  });

  it('audits the update', async () => {
    const client = mockClient(updatedSample);
    await postsUpdateTool(client).handler({ id: 50, title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write).toHaveBeenCalled();
    const entry = audit.write.mock.calls[0][0] as AuditEntry;
    expect(entry.tool).toBe('wp_posts_update');
  });

  it('rejects when no updatable field is provided', async () => {
    const client = mockClient(updatedSample);
    const result = await postsUpdateTool(client).handler({ id: 50 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
