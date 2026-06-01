import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { listCategoriesTool } from '../../../src/tools/taxonomies/list-categories.js';

const sample = {
  id: 5,
  count: 12,
  description: 'Tech-related posts',
  link: 'https://example.com/category/tech/',
  name: 'Technology',
  slug: 'tech',
  taxonomy: 'category',
  parent: 0,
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

describe('wp_taxonomies_list_categories', () => {
  it('returns normalized categories', async () => {
    const client = mockClient([sample]);
    const result = await listCategoriesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        categories: Array<{ id: number; name: string; post_count: number }>;
      };
      expect(data.categories).toHaveLength(1);
      expect(data.categories[0]).toMatchObject({ id: 5, name: 'Technology', post_count: 12 });
    }
  });

  it('hits the correct REST endpoint', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories');
  });

  it('forwards parent and hide_empty filters', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({ parent: 5, hide_empty: true });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ parent: 5, hide_empty: true });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await listCategoriesTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
