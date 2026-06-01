import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesGetTool } from '../../../src/tools/pages/get.js';

const samplePage = {
  id: 10,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'contact',
  status: 'publish',
  type: 'page',
  link: 'https://example.com/contact/',
  title: { rendered: 'Contact', raw: 'Contact' },
  content: { rendered: '<p>Reach us</p>', raw: '<p>Reach us</p>', protected: false },
  excerpt: { rendered: '', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 2,
};

function mockClient(result: unknown, throws?: unknown): WPClient {
  return {
    request: throws
      ? vi.fn().mockRejectedValue(throws)
      : vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_pages_get', () => {
  it('returns normalized page with content', async () => {
    const client = mockClient(samplePage);
    const result = await pagesGetTool(client).handler({ id: 10 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; title: string; content: string };
      expect(data.id).toBe(10);
      expect(data.title).toBe('Contact');
      expect(data.content).toContain('<p>Reach us</p>');
    }
  });

  it('calls REST with context=edit by default', async () => {
    const client = mockClient(samplePage);
    await pagesGetTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages/10');
    expect(call[1].query).toMatchObject({ context: 'edit' });
  });

  it('rejects non-integer id', async () => {
    const client = mockClient(samplePage);
    const result = await pagesGetTool(client).handler({ id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('propagates not_found when WP returns 404', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no page', {}, 404));
    const result = await pagesGetTool(client).handler({ id: 999 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('not_found');
  });
});
