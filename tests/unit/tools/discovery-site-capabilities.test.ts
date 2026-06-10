import { describe, it, expect, vi } from 'vitest';
import { discoverySiteCapabilitiesTool } from '../../../src/tools/discovery/site-capabilities.js';
import type { WPClient } from '../../../src/wp-client.js';

const types = { post: { rest_base: 'posts' }, product: { rest_base: 'product' } };
const taxonomies = {
  category: { rest_base: 'categories' },
  product_cat: { rest_base: 'product_cat' },
};

function mockClient(): WPClient {
  return {
    request: vi.fn((path: string) => {
      if (path === '/wp/v2/types') return Promise.resolve(types);
      if (path === '/wp/v2/taxonomies') return Promise.resolve(taxonomies);
      if (path === '/') return Promise.resolve({ namespaces: ['wp/v2', 'mcp/v1'] });
      return Promise.resolve(null);
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_site_capabilities', () => {
  it('returns combined capabilities summary', async () => {
    const client = mockClient();
    const result = await discoverySiteCapabilitiesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        post_types: string[];
        taxonomies: string[];
        bridge_installed: boolean;
      };
      expect(data.post_types).toContain('product');
      expect(data.taxonomies).toContain('product_cat');
      expect(data.bridge_installed).toBe(true);
    }
  });

  it('requires read', async () => {
    const client = mockClient();
    await discoverySiteCapabilitiesTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
