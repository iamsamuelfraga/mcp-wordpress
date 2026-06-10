import { describe, it, expect, vi } from 'vitest';
import { discoveryTaxonomiesTool } from '../../../src/tools/discovery/taxonomies.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  category: {
    name: 'Categories',
    slug: 'category',
    rest_base: 'categories',
    types: ['post'],
    hierarchical: true,
  },
  post_tag: {
    name: 'Tags',
    slug: 'post_tag',
    rest_base: 'tags',
    types: ['post'],
    hierarchical: false,
  },
  product_cat: {
    name: 'Product cats',
    slug: 'product_cat',
    rest_base: 'product_cat',
    types: ['product'],
    hierarchical: true,
  },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_taxonomies', () => {
  it('returns taxonomies including custom', async () => {
    const client = mockClient();
    const result = await discoveryTaxonomiesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { taxonomies: Array<{ slug: string }> };
      expect(data.taxonomies.find((t) => t.slug === 'product_cat')).toBeDefined();
    }
  });

  it('filters by post type', async () => {
    const client = mockClient();
    await discoveryTaxonomiesTool(client).handler({ type: 'product' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect((req.mock.calls[0][1] as { query: Record<string, unknown> }).query).toMatchObject({
      type: 'product',
    });
  });
});
