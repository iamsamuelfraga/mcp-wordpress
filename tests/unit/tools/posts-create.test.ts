import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsCreateTool } from '../../../src/tools/posts/create.js';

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
  result: { ok: boolean };
}

const createdSample = {
  id: 100,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'new-post',
  status: 'draft',
  type: 'post',
  link: 'https://example.com/?p=100',
  title: { rendered: 'New Post' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Hi</p>', protected: false },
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

describe('wp_posts_create', () => {
  it('creates a draft by default', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({
      title: 'New Post',
      content: '<p>Hi</p>',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ status: 'draft', title: 'New Post' });
  });

  it('requires write-safe mode', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status=publish', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y', status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    const calls = modeGuard.require.mock.calls.map((c) => c[0] as string);
    expect(calls).toContain('write-safe');
    expect(calls).toContain('publish');
  });

  it('invalidates the posts list cache', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'X', content: 'Y' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/posts');
  });

  it('appends to audit log', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({ title: 'New Post', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect(audit.write).toHaveBeenCalled();
    const entry = audit.write.mock.calls[0][0] as AuditEntry;
    expect(entry.tool).toBe('wp_posts_create');
    expect(entry.result.ok).toBe(true);
  });

  it('rejects empty title', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects empty content', async () => {
    const client = mockClient(createdSample);
    const result = await postsCreateTool(client).handler({ title: 'X', content: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('passes through categories and tags', async () => {
    const client = mockClient(createdSample);
    await postsCreateTool(client).handler({
      title: 'X',
      content: 'Y',
      categories: [1, 2],
      tags: [3],
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ categories: [1, 2], tags: [3] });
  });
});
