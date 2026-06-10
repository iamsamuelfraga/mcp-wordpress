import { describe, it, expect, vi } from 'vitest';
import { updateTagTool } from '../../../src/tools/taxonomies/update-tag.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 22,
  count: 4,
  description: 'New',
  link: '',
  name: 'SEO!',
  slug: 'seo',
  taxonomy: 'post_tag',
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

describe('wp_taxonomies_update_tag', () => {
  it('updates name', async () => {
    const client = mockClient();
    await updateTagTool(client).handler({ id: 22, name: 'SEO!' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/tags/22');
    expect(call[1].body).toEqual({ name: 'SEO!' });
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateTagTool(client).handler({ id: 22 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
