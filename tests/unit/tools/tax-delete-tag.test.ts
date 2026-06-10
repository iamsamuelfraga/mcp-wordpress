import { describe, it, expect, vi } from 'vitest';
import { deleteTagTool } from '../../../src/tools/taxonomies/delete-tag.js';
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

describe('wp_taxonomies_delete_tag', () => {
  it('requires confirm token', async () => {
    const client = mockClient();
    const result = await deleteTagTool(client).handler({ id: 22, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
  });

  it('deletes with correct confirm', async () => {
    const client = mockClient();
    await deleteTagTool(client).handler({ id: 22, confirm: 'DELETE_TAG_22' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags/22');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true });
  });
});
