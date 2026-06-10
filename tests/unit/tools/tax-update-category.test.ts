import { describe, it, expect, vi } from 'vitest';
import { updateCategoryTool } from '../../../src/tools/taxonomies/update-category.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 5,
  count: 12,
  description: 'Updated',
  link: '',
  name: 'Tech 2',
  slug: 'tech',
  taxonomy: 'category',
  parent: 0,
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(updated),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; body: Record<string, unknown> };
}

describe('wp_taxonomies_update_category', () => {
  it('updates name', async () => {
    const client = mockClient();
    await updateCategoryTool(client).handler({ id: 5, name: 'Tech 2' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories/5');
    expect(call[1].body).toEqual({ name: 'Tech 2' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await updateCategoryTool(client).handler({ id: 5, name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateCategoryTool(client).handler({ id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
