// tests/unit/tools/media-upload.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { mediaUploadTool } from '../../../src/tools/media/upload.js';

const uploaded = {
  id: 100,
  date: '2026-06-01T10:00:00',
  modified: '2026-06-01T10:00:00',
  slug: 'photo-100',
  status: 'inherit',
  type: 'attachment',
  link: 'https://example.com/photo-100',
  title: { rendered: 'photo.jpg' },
  author: 1,
  alt_text: '',
  caption: { rendered: '' },
  description: { rendered: '' },
  media_type: 'image',
  mime_type: 'image/jpeg',
  source_url: 'https://example.com/wp-content/uploads/photo.jpg',
  media_details: { width: 100, height: 100, filesize: 1000, sizes: {} },
  post: null,
};

function mockClient(): {
  client: WPClient;
  requestBinary: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
} {
  const requestBinary = vi.fn().mockResolvedValue(uploaded);
  const request = vi.fn().mockResolvedValue(uploaded);
  const client = {
    request,
    requestBinary,
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
  return { client, requestBinary, request };
}

interface BinaryCall {
  0: string;
  1: { method: string; mimeType: string; filename: string; bytes: Uint8Array };
}

interface MetaCall {
  0: string;
  1: { method: string; body: Record<string, unknown> };
}

describe('wp_media_upload', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch' as never).mockImplementation(() => {
      const bytes = new Uint8Array([1, 2, 3, 4]);
      return Promise.resolve(
        new Response(bytes, {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        })
      );
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads from base64 data', async () => {
    const { client, requestBinary } = mockClient();
    const result = await mediaUploadTool(client).handler({
      data: Buffer.from([0xff, 0xd8, 0xff]).toString('base64'),
      filename: 'photo.jpg',
      mime_type: 'image/jpeg',
    });
    expect(result.ok).toBe(true);
    expect(requestBinary).toHaveBeenCalledTimes(1);
    const call = requestBinary.mock.calls[0] as unknown as BinaryCall;
    expect(call[0]).toBe('/wp/v2/media');
    expect(call[1].method).toBe('POST');
    expect(call[1].mimeType).toBe('image/jpeg');
    expect(call[1].filename).toBe('photo.jpg');
    expect(call[1].bytes).toBeInstanceOf(Uint8Array);
    expect(call[1].bytes.length).toBe(3);
  });

  it('uploads from URL: fetches, then sends to WP', async () => {
    const { client, requestBinary } = mockClient();
    const result = await mediaUploadTool(client).handler({
      url: 'https://cdn.example.com/some/path/picture.jpg',
    });
    expect(result.ok).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://cdn.example.com/some/path/picture.jpg',
      expect.objectContaining({ method: 'GET' })
    );
    expect(requestBinary).toHaveBeenCalledTimes(1);
    const call = requestBinary.mock.calls[0] as unknown as BinaryCall;
    expect(call[1].filename).toBe('picture.jpg');
    expect(call[1].mimeType).toBe('image/jpeg');
  });

  it('updates metadata (alt_text, caption) after upload', async () => {
    const { client, requestBinary, request } = mockClient();
    requestBinary.mockResolvedValue({ ...uploaded, alt_text: '' });
    request.mockResolvedValue({ ...uploaded, alt_text: 'a cat' });
    await mediaUploadTool(client).handler({
      data: Buffer.from('x').toString('base64'),
      filename: 'cat.jpg',
      mime_type: 'image/jpeg',
      alt_text: 'a cat',
      title: 'Cat photo',
    });
    expect(request).toHaveBeenCalledTimes(1);
    const metaCall = request.mock.calls[0] as unknown as MetaCall;
    expect(metaCall[0]).toBe('/wp/v2/media/100');
    expect(metaCall[1].method).toBe('POST');
    expect(metaCall[1].body).toMatchObject({ alt_text: 'a cat', title: 'Cat photo' });
  });

  it('requires write-safe', async () => {
    const { client } = mockClient();
    await mediaUploadTool(client).handler({
      data: Buffer.from('x').toString('base64'),
      filename: 'x.bin',
      mime_type: 'application/octet-stream',
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects when neither url nor data is provided', async () => {
    const { client } = mockClient();
    const result = await mediaUploadTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects when both url and data are provided', async () => {
    const { client } = mockClient();
    const result = await mediaUploadTool(client).handler({
      url: 'https://example.com/x.jpg',
      data: Buffer.from('x').toString('base64'),
      filename: 'x.jpg',
      mime_type: 'image/jpeg',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('rejects file larger than 25 MB', async () => {
    const { client } = mockClient();
    const big = new Uint8Array(26 * 1024 * 1024);
    const result = await mediaUploadTool(client).handler({
      data: Buffer.from(big).toString('base64'),
      filename: 'big.bin',
      mime_type: 'application/octet-stream',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('audits the upload', async () => {
    const { client } = mockClient();
    await mediaUploadTool(client).handler({
      data: Buffer.from('x').toString('base64'),
      filename: 'x.jpg',
      mime_type: 'image/jpeg',
    });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as { tool: string };
    expect(entry.tool).toBe('wp_media_upload');
  });
});
