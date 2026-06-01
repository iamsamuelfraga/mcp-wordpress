import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizeMedia, type WPMedia } from './helpers/normalize.js';
import { WPError } from '../../utils/errors.js';

const MAX_BYTES = 25 * 1024 * 1024;

const inputSchema = z
  .object({
    url: z.string().url().optional(),
    data: z.string().optional(),
    filename: z.string().min(1).optional(),
    mime_type: z.string().min(1).optional(),
    title: z.string().optional(),
    alt_text: z.string().optional(),
    caption: z.string().optional(),
    description: z.string().optional(),
    post: z.number().int().positive().optional(),
  })
  .strict()
  .refine((v) => Boolean(v.url) !== Boolean(v.data), {
    message: 'Provide exactly one of url or data (mutually exclusive)',
    path: ['data'],
  })
  .refine((v) => !v.data || (Boolean(v.filename) && Boolean(v.mime_type)), {
    message: 'When using data (base64), filename and mime_type are required',
    path: ['filename'],
  });

async function fetchUrl(
  url: string
): Promise<{ bytes: Uint8Array; mimeType: string; filename: string }> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'GET' });
  } catch (err) {
    throw new WPError('network', `Failed to fetch source URL: ${(err as Error).message}`);
  }
  if (!response.ok) {
    throw new WPError(
      'wp_rest_error',
      `Source URL returned HTTP ${response.status}`,
      { url, status: response.status }
    );
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim() ?? 'application/octet-stream';
  const pathname = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return '';
    }
  })();
  const segments = pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  const filename = last && last.length > 0 ? last : 'attachment.bin';
  return { bytes, mimeType, filename };
}

export function mediaUploadTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_media_upload',
    description:
      'Upload a file to the WordPress media library. Provide EITHER `url` (the server will fetch the URL and forward the bytes) OR `data` (a base64-encoded string) with `filename` and `mime_type`. Optional metadata: title, alt_text, caption, description, post (attach to a post). Max 25 MB.',
    toolset: 'media',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');

      let bytes: Uint8Array;
      let filename: string;
      let mimeType: string;

      if (input.url) {
        const fetched = await fetchUrl(input.url);
        bytes = fetched.bytes;
        filename = input.filename ?? fetched.filename;
        mimeType = input.mime_type ?? fetched.mimeType;
      } else {
        if (!input.data || !input.filename || !input.mime_type) {
          throw new WPError('validation', 'Internal: data path missing required fields');
        }
        bytes = new Uint8Array(Buffer.from(input.data, 'base64'));
        filename = input.filename;
        mimeType = input.mime_type;
      }

      if (bytes.length === 0) {
        throw new WPError('validation', 'Empty file body');
      }
      if (bytes.length > MAX_BYTES) {
        throw new WPError(
          'validation',
          `File size ${bytes.length} exceeds maximum ${MAX_BYTES} bytes (25 MB)`,
          { size: bytes.length, max: MAX_BYTES }
        );
      }

      const startedAt = Date.now();
      const created = await client.requestBinary<WPMedia>('/wp/v2/media', {
        method: 'POST',
        bytes,
        filename,
        mimeType,
        cacheInvalidatePrefixes: ['/wp/v2/media'],
      });

      const metaUpdate: Record<string, unknown> = {};
      if (input.title !== undefined) metaUpdate.title = input.title;
      if (input.alt_text !== undefined) metaUpdate.alt_text = input.alt_text;
      if (input.caption !== undefined) metaUpdate.caption = input.caption;
      if (input.description !== undefined) metaUpdate.description = input.description;
      if (input.post !== undefined) metaUpdate.post = input.post;

      let final: WPMedia = created;
      if (Object.keys(metaUpdate).length > 0) {
        final = await client.request<WPMedia>(`/wp/v2/media/${created.id}`, {
          method: 'POST',
          body: metaUpdate,
          cacheInvalidatePrefixes: ['/wp/v2/media'],
        });
      }

      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_media_upload',
        mode: client.config.mode,
        params: { filename, mimeType, source: input.url ? 'url' : 'data', size: bytes.length },
        result: { ok: true, data: { id: final.id, source_url: final.source_url } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });

      return normalizeMedia(final);
    },
  });
}
