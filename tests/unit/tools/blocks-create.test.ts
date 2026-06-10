import { describe, it, expect, vi } from 'vitest';
import { blocksCreateTool } from '../../../src/tools/blocks/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = {
  id: 99,
  date: '',
  modified: '',
  slug: 'new',
  status: 'publish',
  type: 'wp_block',
  link: '',
  title: { rendered: 'New' },
  content: { rendered: '<!-- wp:paragraph -->Hi<!-- /wp:paragraph -->', protected: false },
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

describe('wp_blocks_create', () => {
  it('creates a reusable block', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({
      title: 'New',
      content: '<!-- wp:paragraph -->Hi<!-- /wp:paragraph -->',
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/blocks');
    expect(call[1].method).toBe('POST');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({ title: 'X', content: 'Y' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await blocksCreateTool(client).handler({ title: 'X', content: 'Y' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_blocks_create');
  });

  it('rejects empty title', async () => {
    const client = mockClient();
    const result = await blocksCreateTool(client).handler({ title: '', content: 'Y' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
