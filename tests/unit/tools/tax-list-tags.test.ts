import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { listTagsTool } from '../../../src/tools/taxonomies/list-tags.js';

const sample = {
  id: 11,
  count: 4,
  description: '',
  link: 'https://example.com/tag/wordpress/',
  name: 'WordPress',
  slug: 'wordpress',
  taxonomy: 'post_tag',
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

describe('wp_taxonomies_list_tags', () => {
  it('returns normalized tags', async () => {
    const client = mockClient([sample]);
    const result = await listTagsTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        tags: Array<{ id: number; name: string; post_count: number; parent_id: number | null }>;
      };
      expect(data.tags).toHaveLength(1);
      expect(data.tags[0]).toMatchObject({
        id: 11,
        name: 'WordPress',
        post_count: 4,
        parent_id: null,
      });
    }
  });

  it('hits /wp/v2/tags', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({});
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags');
  });

  it('forwards search and hide_empty', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({ search: 'wp', hide_empty: true });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'wp', hide_empty: true });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await listTagsTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });
});
