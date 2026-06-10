import { describe, it, expect, vi } from 'vitest';
import { cptUpdateTool } from '../../../src/tools/cpt/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { id: 5, type: 'product', status: 'publish' };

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

describe('wp_cpt_update', () => {
  it('partial update', async () => {
    const client = mockClient();
    await cptUpdateTool(client).handler({ post_type: 'product', id: 5, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product/5');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await cptUpdateTool(client).handler({ post_type: 'product', id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
