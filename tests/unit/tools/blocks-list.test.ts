import { describe, it, expect, vi } from 'vitest';
import { blocksListTool } from '../../../src/tools/blocks/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 1,
  date: '',
  modified: '',
  slug: 'cta',
  status: 'publish',
  type: 'wp_block',
  link: '',
  title: { rendered: 'CTA' },
  content: { rendered: '<!-- wp:button -->', protected: false },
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
  1: { query: Record<string, unknown> };
}

describe('wp_blocks_list', () => {
  it('returns blocks', async () => {
    const client = mockClient([sample]);
    const result = await blocksListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { blocks: Array<{ id: number; title: string }> };
      expect(data.blocks[0]).toMatchObject({ id: 1, title: 'CTA' });
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/blocks');
  });

  it('forwards search', async () => {
    const client = mockClient([]);
    await blocksListTool(client).handler({ search: 'cta' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'cta' });
  });

  it('requires read', async () => {
    const client = mockClient([]);
    await blocksListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
