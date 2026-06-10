import { describe, it, expect, vi } from 'vitest';
import { blocksGetTool } from '../../../src/tools/blocks/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 1,
  date: '',
  modified: '',
  slug: 'cta',
  status: 'publish',
  type: 'wp_block',
  link: '',
  title: { rendered: 'CTA', raw: 'CTA' },
  content: { rendered: '<!-- wp:button -->', raw: '<!-- wp:button -->', protected: false },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_blocks_get', () => {
  it('returns block with content', async () => {
    const client = mockClient();
    const result = await blocksGetTool(client).handler({ id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.content).toContain('wp:button');
    }
  });

  it('calls /wp/v2/blocks/1', async () => {
    const client = mockClient();
    await blocksGetTool(client).handler({ id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/blocks/1');
  });
});
