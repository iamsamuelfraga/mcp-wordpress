import { describe, it, expect, vi } from 'vitest';
import { mediaGetTool } from '../../../src/tools/media/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 7,
  date: '',
  modified: '',
  slug: 'p',
  status: 'inherit',
  type: 'attachment',
  link: '',
  title: { rendered: 'P' },
  author: 1,
  alt_text: 'A',
  caption: { rendered: '' },
  description: { rendered: '' },
  media_type: 'image',
  mime_type: 'image/jpeg',
  source_url: 'https://x.com/p.jpg',
  media_details: { width: 100, height: 100, filesize: 1000, sizes: {} },
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_media_get', () => {
  it('returns media item', async () => {
    const client = mockClient();
    const result = await mediaGetTool(client).handler({ id: 7 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number; source_url: string };
      expect(data.id).toBe(7);
      expect(data.source_url).toBe('https://x.com/p.jpg');
    }
  });

  it('calls /wp/v2/media/7', async () => {
    const client = mockClient();
    await mediaGetTool(client).handler({ id: 7 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/media/7');
  });
});
