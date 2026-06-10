import { describe, it, expect, vi } from 'vitest';
import { pagesRestoreRevisionTool } from '../../../src/tools/pages/restore-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const revision = {
  id: 201,
  title: { rendered: 'V1', raw: 'V1' },
  excerpt: { rendered: '', raw: '' },
  content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' },
};
const updated = { id: 200, status: 'publish' };

function mockClient(): WPClient {
  return {
    request: vi.fn((path: string, opts?: { method?: string }) => {
      if (path.includes('/revisions/')) return Promise.resolve(revision);
      if (opts?.method === 'POST') return Promise.resolve(updated);
      return Promise.resolve(null);
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_pages_restore_revision', () => {
  it('updates parent page with revision content', async () => {
    const client = mockClient();
    const result = await pagesRestoreRevisionTool(client).handler({
      page_id: 200,
      revision_id: 201,
    });
    expect(result.ok).toBe(true);
  });
});
