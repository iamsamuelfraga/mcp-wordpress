import { describe, it, expect, vi } from 'vitest';
import { pagesGetRevisionTool } from '../../../src/tools/pages/get-revision.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 201,
  parent: 200,
  date: '',
  modified: '',
  author: 1,
  slug: '',
  title: { rendered: 'V1' },
  excerpt: { rendered: '' },
  content: { rendered: '<p>v1</p>', raw: '<p>v1</p>' },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_pages_get_revision', () => {
  it('calls /wp/v2/pages/{id}/revisions/{rid}', async () => {
    const client = mockClient();
    await pagesGetRevisionTool(client).handler({ page_id: 200, revision_id: 201 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/pages/200/revisions/201');
  });
});
