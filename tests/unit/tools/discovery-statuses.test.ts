import { describe, it, expect, vi } from 'vitest';
import { discoveryStatusesTool } from '../../../src/tools/discovery/statuses.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  publish: { name: 'Published', slug: 'publish', public: true, queryable: true },
  draft: { name: 'Draft', slug: 'draft', public: false, queryable: false },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_post_statuses', () => {
  it('returns statuses', async () => {
    const client = mockClient();
    const result = await discoveryStatusesTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { statuses: Array<{ slug: string }> };
      expect(data.statuses.length).toBe(2);
    }
  });
});
