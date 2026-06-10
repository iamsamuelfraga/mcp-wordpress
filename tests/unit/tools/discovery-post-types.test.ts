import { describe, it, expect, vi } from 'vitest';
import { discoveryPostTypesTool } from '../../../src/tools/discovery/post-types.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  post: {
    name: 'Posts',
    slug: 'post',
    rest_base: 'posts',
    hierarchical: false,
    taxonomies: ['category', 'post_tag'],
    supports: { title: true, editor: true },
  },
  page: {
    name: 'Pages',
    slug: 'page',
    rest_base: 'pages',
    hierarchical: true,
    taxonomies: [],
    supports: { title: true },
  },
  product: {
    name: 'Products',
    slug: 'product',
    rest_base: 'product',
    hierarchical: false,
    taxonomies: ['product_cat'],
    supports: { title: true },
  },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_post_types', () => {
  it('returns list of post types', async () => {
    const client = mockClient();
    const result = await discoveryPostTypesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { types: Array<{ slug: string; rest_base: string }> };
      expect(data.types.length).toBe(3);
      expect(data.types.find((t) => t.slug === 'product')).toBeDefined();
    }
  });

  it('requires read', async () => {
    const client = mockClient();
    await discoveryPostTypesTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
