import { describe, it, expect, vi } from 'vitest';
import { deleteCategoryTool } from '../../../src/tools/taxonomies/delete-category.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue({ deleted: true }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; query: Record<string, unknown> };
}

describe('wp_taxonomies_delete_category', () => {
  it('requires confirm token', async () => {
    const client = mockClient();
    const result = await deleteCategoryTool(client).handler({ id: 5, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('deletes with correct confirm', async () => {
    const client = mockClient();
    await deleteCategoryTool(client).handler({ id: 5, confirm: 'DELETE_CATEGORY_5' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/categories/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true });
  });

  it('requires hard-delete tier', async () => {
    const client = mockClient();
    await deleteCategoryTool(client).handler({ id: 5, confirm: 'DELETE_CATEGORY_5' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });
});
