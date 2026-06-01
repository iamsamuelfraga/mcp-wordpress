import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesCreateTool } from '../../../src/tools/pages/create.js';

const createdSample = {
  id: 200,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'new-page',
  status: 'draft',
  type: 'page',
  link: 'https://example.com/?page_id=200',
  title: { rendered: 'New Page' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Hi</p>', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 0,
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

describe('wp_pages_create', () => {
  it('creates a draft page by default', async () => {
    const client = mockClient(createdSample);
    const result = await pagesCreateTool(client).handler({
      title: 'New Page',
      content: '<p>Hi</p>',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ status: 'draft', title: 'New Page' });
  });

  it('supports parent and menu_order', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({
      title: 'Sub',
      content: 'Sub content',
      parent: 10,
      menu_order: 3,
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toMatchObject({ parent: 10, menu_order: 3 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status=publish', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y', status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    const calls = (modeGuard.require.mock.calls as unknown as Array<[string]>).map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('invalidates pages list cache', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'X', content: 'Y' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].cacheInvalidatePrefixes).toContain('/wp/v2/pages');
  });

  it('audits create', async () => {
    const client = mockClient(createdSample);
    await pagesCreateTool(client).handler({ title: 'New Page', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_pages_create');
  });

  it('rejects empty title', async () => {
    const client = mockClient(createdSample);
    const result = await pagesCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
