import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { assignToPostTool } from '../../../src/tools/taxonomies/assign-to-post.js';

const updated = {
  id: 200,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'post',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=200',
  title: { rendered: 'Post' },
  excerpt: { rendered: '' },
  content: { rendered: '', protected: false },
  author: 1,
  featured_media: 0,
  categories: [1, 2],
  tags: [3, 4],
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

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown>; cacheInvalidatePrefixes?: string[] };
}

describe('wp_taxonomies_assign_to_post', () => {
  it('assigns categories and tags to a post', async () => {
    const client = mockClient(updated);
    const result = await assignToPostTool(client).handler({
      post_id: 200,
      category_ids: [1, 2],
      tag_ids: [3, 4],
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts/200');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ categories: [1, 2], tags: [3, 4] });
  });

  it('supports categories only', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ categories: [1] });
  });

  it('supports tags only', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, tag_ids: [5] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ tags: [5] });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('invalidates posts cache', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/posts');
  });

  it('audits assign', async () => {
    const client = mockClient(updated);
    await assignToPostTool(client).handler({ post_id: 200, category_ids: [1] });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_taxonomies_assign_to_post');
  });

  it('rejects when neither category_ids nor tag_ids provided', async () => {
    const client = mockClient(updated);
    const result = await assignToPostTool(client).handler({ post_id: 200 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
