import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesUpdateTool } from '../../../src/tools/pages/update.js';

const updatedSample = {
  id: 30,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'updated',
  status: 'draft',
  type: 'page',
  link: 'https://example.com/?page_id=30',
  title: { rendered: 'Updated Title' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>Updated</p>', protected: false },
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
  1: { method: string; body: Record<string, unknown> };
}

describe('wp_pages_update', () => {
  it('partial update: only title', async () => {
    const client = mockClient(updatedSample);
    const result = await pagesUpdateTool(client).handler({ id: 30, title: 'Updated Title' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages/30');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ title: 'Updated Title' });
  });

  it('supports updating parent (re-parenting)', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, parent: 99 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ parent: 99 });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('requires publish tier when status changes to publish', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, status: 'publish' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    const calls = (modeGuard.require.mock.calls as unknown as Array<[string]>).map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('audits update', async () => {
    const client = mockClient(updatedSample);
    await pagesUpdateTool(client).handler({ id: 30, title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_pages_update');
  });

  it('rejects when no updatable field is provided', async () => {
    const client = mockClient(updatedSample);
    const result = await pagesUpdateTool(client).handler({ id: 30 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
