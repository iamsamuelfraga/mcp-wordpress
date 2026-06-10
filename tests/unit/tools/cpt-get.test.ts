import { describe, it, expect, vi } from 'vitest';
import { cptGetTool } from '../../../src/tools/cpt/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 1,
  type: 'product',
  title: { rendered: 'W' },
  content: { rendered: '<p>Hi</p>', raw: 'Hi', protected: false },
  slug: 'w',
  status: 'publish',
  date: '',
  modified: '',
  link: '',
  meta: {},
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_cpt_get', () => {
  it('returns item with content', async () => {
    const client = mockClient();
    const result = await cptGetTool(client).handler({ post_type: 'product', id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; content: string };
      expect(data.id).toBe(1);
      expect(data.content).toContain('Hi');
    }
  });

  it('calls /wp/v2/product/1', async () => {
    const client = mockClient();
    await cptGetTool(client).handler({ post_type: 'product', id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/product/1');
  });
});
