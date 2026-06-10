import { describe, it, expect, vi } from 'vitest';
import { pagesGetRevisionsTool } from '../../../src/tools/pages/get-revisions.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = [
  {
    id: 201,
    parent: 200,
    date: '',
    modified: '',
    author: 1,
    slug: '200-r1',
    title: { rendered: 'V1' },
    excerpt: { rendered: '' },
    content: { rendered: '<p>v1</p>' },
  },
];

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_pages_get_revisions', () => {
  it('lists revisions', async () => {
    const client = mockClient();
    const result = await pagesGetRevisionsTool(client).handler({ page_id: 200 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { count: number; revisions: Array<{ id: number }> };
      expect(data.count).toBe(1);
      expect(data.revisions[0].id).toBe(201);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/pages/200/revisions');
  });
});
