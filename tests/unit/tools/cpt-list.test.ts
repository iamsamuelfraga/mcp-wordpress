import { describe, it, expect, vi } from 'vitest';
import { cptListTool } from '../../../src/tools/cpt/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = [
  {
    id: 1,
    type: 'product',
    title: { rendered: 'Widget' },
    slug: 'widget',
    status: 'publish',
    date: '2026-06-01',
    modified: '2026-06-01',
    link: 'https://x.com/widget',
    meta: {},
  },
];

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, unknown> };
}

describe('wp_cpt_list', () => {
  it('lists items of a custom post type', async () => {
    const client = mockClient(sample);
    const result = await cptListTool(client).handler({ post_type: 'product' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/product');
  });

  it('rejects when post_type missing', async () => {
    const client = mockClient(sample);
    const result = await cptListTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('requires read', async () => {
    const client = mockClient(sample);
    await cptListTool(client).handler({ post_type: 'product' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
