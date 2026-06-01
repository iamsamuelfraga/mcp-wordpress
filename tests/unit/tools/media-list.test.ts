// tests/unit/tools/media-list.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { mediaListTool } from '../../../src/tools/media/list.js';

const sample = {
  id: 7,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'photo',
  status: 'inherit',
  type: 'attachment',
  link: 'https://example.com/photo/',
  title: { rendered: 'Photo' },
  author: 1,
  alt_text: 'A photo',
  caption: { rendered: '' },
  description: { rendered: '' },
  media_type: 'image',
  mime_type: 'image/jpeg',
  source_url: 'https://example.com/wp-content/uploads/photo.jpg',
  media_details: { width: 1600, height: 900, filesize: 234567, sizes: {} },
  post: null,
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { query: Record<string, string | number | boolean | undefined> };
}

describe('wp_media_list', () => {
  it('returns normalized media items', async () => {
    const client = mockClient([sample]);
    const result = await mediaListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { media: Array<{ id: number; source_url: string }> };
      expect(data.media).toHaveLength(1);
      expect(data.media[0]).toMatchObject({
        id: 7,
        source_url: 'https://example.com/wp-content/uploads/photo.jpg',
      });
    }
  });

  it('forwards filter by media_type', async () => {
    const client = mockClient([]);
    await mediaListTool(client).handler({ media_type: 'image' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/media');
    expect(call[1].query).toMatchObject({ media_type: 'image' });
  });

  it('forwards search and date filters', async () => {
    const client = mockClient([]);
    await mediaListTool(client).handler({
      search: 'logo',
      after: '2026-01-01T00:00:00Z',
      before: '2026-12-31T23:59:59Z',
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({
      search: 'logo',
      after: '2026-01-01T00:00:00Z',
      before: '2026-12-31T23:59:59Z',
    });
  });

  it('clamps per_page to 100', async () => {
    const client = mockClient([]);
    await mediaListTool(client).handler({ per_page: 999 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query.per_page).toBe(100);
  });

  it('rejects invalid media_type', async () => {
    const client = mockClient([]);
    const result = await mediaListTool(client).handler({ media_type: 'spaceship' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
