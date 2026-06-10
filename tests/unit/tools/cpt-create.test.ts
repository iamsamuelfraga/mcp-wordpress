import { describe, it, expect, vi } from 'vitest';
import { cptCreateTool } from '../../../src/tools/cpt/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = {
  id: 99,
  type: 'product',
  title: { rendered: 'New' },
  slug: 'new',
  status: 'draft',
  date: '',
  modified: '',
  link: '',
  meta: {},
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(created),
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

describe('wp_cpt_create', () => {
  it('creates an item', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'New' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product');
    expect(call[1].method).toBe('POST');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await cptCreateTool(client).handler({ post_type: 'product', title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_cpt_create');
  });
});
