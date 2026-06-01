import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { pagesListTool } from '../../../src/tools/pages/list.js';

const samplePage = {
  id: 5,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'about',
  status: 'publish',
  type: 'page',
  link: 'https://example.com/about/',
  title: { rendered: 'About' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>About us</p>', protected: false },
  author: 1,
  featured_media: 0,
  parent: 0,
  menu_order: 1,
  template: '',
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
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_pages_list', () => {
  it('returns normalized pages', async () => {
    const client = mockClient([samplePage]);
    const result = await pagesListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        pages: Array<{ id: number; title: string; parent_id: number | null }>;
      };
      expect(data.pages).toHaveLength(1);
      expect(data.pages[0]).toMatchObject({ id: 5, title: 'About', parent_id: null });
    }
  });

  it('forwards parent filter', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({ parent: 5 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/pages');
    expect(call[1].query).toMatchObject({ parent: 5 });
  });

  it('orders by menu_order by default', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ orderby: 'menu_order', order: 'asc' });
  });

  it('rejects invalid status', async () => {
    const client = mockClient([]);
    const result = await pagesListTool(client).handler({ status: 'bogus' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await pagesListTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
