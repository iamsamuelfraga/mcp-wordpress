import { describe, it, expect, vi } from 'vitest';
import { getCategoryTool } from '../../../src/tools/taxonomies/get-category.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 5,
  count: 12,
  description: 'Tech',
  link: '',
  name: 'Tech',
  slug: 'tech',
  taxonomy: 'category',
  parent: 0,
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_taxonomies_get_category', () => {
  it('returns the category', async () => {
    const client = mockClient();
    const result = await getCategoryTool(client).handler({ id: 5 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; name: string };
      expect(data).toMatchObject({ id: 5, name: 'Tech' });
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/categories/5');
  });

  it('requires read', async () => {
    const client = mockClient();
    await getCategoryTool(client).handler({ id: 5 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
