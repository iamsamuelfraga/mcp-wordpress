import { describe, it, expect, vi } from 'vitest';
import { getTagTool } from '../../../src/tools/taxonomies/get-tag.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 22,
  count: 4,
  description: '',
  link: '',
  name: 'SEO',
  slug: 'seo',
  taxonomy: 'post_tag',
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_taxonomies_get_tag', () => {
  it('returns the tag', async () => {
    const client = mockClient();
    const result = await getTagTool(client).handler({ id: 22 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number };
      expect(data.id).toBe(22);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/tags/22');
  });
});
