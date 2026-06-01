// tests/unit/tools/media-set-alt-text.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { mediaSetAltTextTool } from '../../../src/tools/media/set-alt-text.js';

const updated = {
  id: 50,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T11:00:00',
  slug: 'photo',
  status: 'inherit',
  type: 'attachment',
  link: 'https://example.com/photo',
  title: { rendered: 'Photo' },
  author: 1,
  alt_text: 'A new alt',
  caption: { rendered: 'A new caption' },
  description: { rendered: '' },
  media_type: 'image',
  mime_type: 'image/jpeg',
  source_url: 'https://example.com/photo.jpg',
  media_details: { sizes: {} },
  post: null,
};

function mockClient(result: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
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

describe('wp_media_set_alt_text', () => {
  it('updates alt_text', async () => {
    const client = mockClient(updated);
    const result = await mediaSetAltTextTool(client).handler({ id: 50, alt_text: 'A new alt' });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/media/50');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ alt_text: 'A new alt' });
  });

  it('updates caption and description if provided', async () => {
    const client = mockClient(updated);
    await mediaSetAltTextTool(client).handler({
      id: 50,
      alt_text: 'X',
      caption: 'C',
      description: 'D',
    });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ alt_text: 'X', caption: 'C', description: 'D' });
  });

  it('requires write-safe', async () => {
    const client = mockClient(updated);
    await mediaSetAltTextTool(client).handler({ id: 50, alt_text: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits update', async () => {
    const client = mockClient(updated);
    await mediaSetAltTextTool(client).handler({ id: 50, alt_text: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_media_set_alt_text');
  });
});
