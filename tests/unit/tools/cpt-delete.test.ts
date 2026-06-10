import { describe, it, expect, vi } from 'vitest';
import { cptDeleteTool } from '../../../src/tools/cpt/delete.js';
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

describe('wp_cpt_delete', () => {
  it('trashes by default', async () => {
    const client = mockClient();
    await cptDeleteTool(client).handler({ post_type: 'product', id: 5 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('force requires confirm', async () => {
    const client = mockClient();
    const result = await cptDeleteTool(client).handler({
      post_type: 'product',
      id: 5,
      force: true,
      confirm: 'NOPE',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits', async () => {
    const client = mockClient();
    await cptDeleteTool(client).handler({ post_type: 'product', id: 5 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_cpt_delete');
  });
});
