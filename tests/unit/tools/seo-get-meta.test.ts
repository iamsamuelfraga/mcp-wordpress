import { describe, it, expect, vi } from 'vitest';
import { seoGetMetaTool } from '../../../src/tools/seo/get-meta.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(meta: Record<string, unknown>): WPClient {
  const seoProvider = {
    name: 'bridge',
    capabilities: () => ({
      supports_json_ld: true,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: false,
      notes: [],
    }),
    getMeta: vi.fn().mockResolvedValue(meta),
    setMeta: vi.fn(),
  };
  return {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_get_meta', () => {
  it('returns the meta from the provider', async () => {
    const client = mockClient({ description: 'D', og_title: 'T' });
    const result = await seoGetMetaTool(client).handler({ post_id: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        meta: { description: string; og_title: string };
        provider: string;
      };
      expect(data.meta.description).toBe('D');
      expect(data.meta.og_title).toBe('T');
      expect(data.provider).toBe('bridge');
    }
  });

  it('rejects non-integer post_id', async () => {
    const client = mockClient({});
    const result = await seoGetMetaTool(client).handler({ post_id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read tier', async () => {
    const client = mockClient({});
    await seoGetMetaTool(client).handler({ post_id: 42 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
