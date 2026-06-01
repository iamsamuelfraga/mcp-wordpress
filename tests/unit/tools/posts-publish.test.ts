import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsPublishTool } from '../../../src/tools/posts/publish.js';

interface RequestCall {
  0: string;
  1: {
    method?: string;
    body?: Record<string, unknown>;
  };
}

interface AuditEntry {
  tool: string;
}

const publishedSample = {
  id: 75,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'now-live',
  status: 'publish',
  type: 'post',
  link: 'https://example.com/?p=75',
  title: { rendered: 'Now Live' },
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

describe('wp_posts_publish', () => {
  it('sets status to publish via POST', async () => {
    const client = mockClient(publishedSample);
    const result = await postsPublishTool(client).handler({ id: 75 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts/75');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ status: 'publish' });
  });

  it('requires publish tier', async () => {
    const client = mockClient(publishedSample);
    await postsPublishTool(client).handler({ id: 75 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('publish');
  });

  it('audits the publish event', async () => {
    const client = mockClient(publishedSample);
    await postsPublishTool(client).handler({ id: 75 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as AuditEntry;
    expect(entry.tool).toBe('wp_posts_publish');
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(publishedSample);
    const result = await postsPublishTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
  });
});
