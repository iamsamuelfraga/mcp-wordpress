import { describe, it, expect, vi } from 'vitest';
import { seoSetMetaTool } from '../../../src/tools/seo/set-meta.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(): { client: WPClient; setMeta: ReturnType<typeof vi.fn> } {
  const setMeta = vi.fn().mockResolvedValue({ description: 'D', og_title: 'T' });
  const seoProvider = {
    name: 'bridge',
    capabilities: () => ({
      supports_json_ld: true,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: false,
      notes: [],
    }),
    getMeta: vi.fn(),
    setMeta,
  };
  const client = {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
  return { client, setMeta };
}

describe('wp_seo_set_meta', () => {
  it('writes partial meta via the active provider', async () => {
    const { client, setMeta } = mockClient();
    const result = await seoSetMetaTool(client).handler({
      post_id: 42,
      meta: { description: 'D', og_title: 'T' },
    });
    expect(result.ok).toBe(true);
    expect(setMeta).toHaveBeenCalledWith(42, { description: 'D', og_title: 'T' });
  });

  it('requires write-safe', async () => {
    const { client } = mockClient();
    await seoSetMetaTool(client).handler({ post_id: 42, meta: { description: 'X' } });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits the change', async () => {
    const { client } = mockClient();
    await seoSetMetaTool(client).handler({ post_id: 42, meta: { description: 'X' } });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_seo_set_meta');
  });

  it('rejects empty meta object', async () => {
    const { client } = mockClient();
    const result = await seoSetMetaTool(client).handler({ post_id: 42, meta: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects too-long description', async () => {
    const { client } = mockClient();
    const result = await seoSetMetaTool(client).handler({
      post_id: 42,
      meta: { description: 'x'.repeat(501) },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
