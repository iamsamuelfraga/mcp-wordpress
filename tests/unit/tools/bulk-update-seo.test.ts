import { describe, it, expect, vi } from 'vitest';
import { bulkUpdateSeoTool } from '../../../src/tools/bulk/update-seo.js';
import type { WPClient } from '../../../src/wp-client.js';
import { confirmTokenForBulkSeo } from '../../../src/tools/bulk/helpers/confirm-token.js';

const samplePosts = [
  { id: 1, title: { rendered: 'A' }, status: 'publish', slug: 'a', link: 'https://example.com/a' },
  { id: 2, title: { rendered: 'B' }, status: 'publish', slug: 'b', link: 'https://example.com/b' },
  { id: 3, title: { rendered: 'C' }, status: 'publish', slug: 'c', link: 'https://example.com/c' },
];

function mockClient(): {
  client: WPClient;
  setMeta: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
} {
  const setMeta = vi.fn().mockResolvedValue({ description: 'D' });
  const request = vi.fn(() => Promise.resolve(samplePosts));
  const client = {
    request,
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'full' },
    getSeoProvider: vi.fn().mockResolvedValue({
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
    }),
  } as unknown as WPClient;
  return { client, setMeta, request };
}

describe('wp_bulk_update_seo', () => {
  it('dry-run lists candidates without writing', async () => {
    const { client, setMeta } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        dry_run: boolean;
        affected_count: number;
        confirm_token: string;
      };
      expect(data.dry_run).toBe(true);
      expect(data.affected_count).toBe(3);
      expect(data.confirm_token).toBe(confirmTokenForBulkSeo({ status: 'publish' }));
    }
    expect(setMeta).not.toHaveBeenCalled();
  });

  it('apply mode writes meta via active provider per post', async () => {
    const { client, setMeta } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
      dry_run: false,
      confirm: confirmTokenForBulkSeo({ status: 'publish' }),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { applied: number; failed: number };
      expect(data.applied).toBe(3);
    }
    expect(setMeta).toHaveBeenCalledTimes(3);
    expect(setMeta).toHaveBeenCalledWith(1, { description: 'D' });
    expect(setMeta).toHaveBeenCalledWith(3, { description: 'D' });
  });

  it('apply mode without correct confirm token errors confirm_required', async () => {
    const { client } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
      dry_run: false,
      confirm: 'NOPE',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('requires bulk tier', async () => {
    const { client } = mockClient();
    await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: { description: 'D' },
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('bulk');
  });

  it('rejects empty meta', async () => {
    const { client } = mockClient();
    const result = await bulkUpdateSeoTool(client).handler({
      filter: { status: 'publish' },
      meta: {},
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
