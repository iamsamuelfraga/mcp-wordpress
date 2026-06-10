import { describe, it, expect, vi } from 'vitest';
import { blocksUpdateTool } from '../../../src/tools/blocks/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 1,
  date: '',
  modified: '',
  slug: 'cta',
  status: 'publish',
  type: 'wp_block',
  link: '',
  title: { rendered: 'Updated' },
  content: { rendered: '', protected: false },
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

describe('wp_blocks_update', () => {
  it('updates title only', async () => {
    const client = mockClient();
    await blocksUpdateTool(client).handler({ id: 1, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/blocks/1');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await blocksUpdateTool(client).handler({ id: 1, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await blocksUpdateTool(client).handler({ id: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
