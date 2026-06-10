import { describe, it, expect, vi } from 'vitest';
import { mediaUpdateTool } from '../../../src/tools/media/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 7,
  date: '',
  modified: '',
  slug: 'p',
  status: 'inherit',
  type: 'attachment',
  link: '',
  title: { rendered: 'Updated' },
  author: 1,
  alt_text: '',
  caption: { rendered: '' },
  description: { rendered: '' },
  media_type: 'image',
  mime_type: 'image/jpeg',
  source_url: '',
  media_details: { sizes: {} },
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

describe('wp_media_update', () => {
  it('updates title only', async () => {
    const client = mockClient();
    await mediaUpdateTool(client).handler({ id: 7, title: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/media/7');
    expect(call[1].body).toEqual({ title: 'Updated' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await mediaUpdateTool(client).handler({ id: 7, title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await mediaUpdateTool(client).handler({ id: 7 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
