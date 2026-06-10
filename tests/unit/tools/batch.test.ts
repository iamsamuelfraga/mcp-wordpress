import { describe, it, expect, vi } from 'vitest';
import { batchTool } from '../../../src/tools/batch/batch.js';
import type { WPClient } from '../../../src/wp-client.js';

const batchResponse = {
  responses: [
    { status: 200, body: { id: 1 } },
    { status: 200, body: { id: 2 } },
  ],
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(batchResponse),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; body: { requests: unknown[]; validation: string } };
}

describe('wp_batch', () => {
  it('sends batched requests', async () => {
    const client = mockClient();
    const result = await batchTool(client).handler({
      requests: [
        { method: 'POST', path: '/wp/v2/posts/1', body: { title: 'A' } },
        { method: 'POST', path: '/wp/v2/posts/2', body: { title: 'B' } },
      ],
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/batch/v1');
    expect(call[1].method).toBe('POST');
    expect(call[1].body.requests.length).toBe(2);
    expect(call[1].body.validation).toBe('require-all-validate');
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await batchTool(client).handler({
      requests: [{ method: 'POST', path: '/wp/v2/posts/1', body: {} }],
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits', async () => {
    const client = mockClient();
    await batchTool(client).handler({
      requests: [{ method: 'POST', path: '/wp/v2/posts/1', body: {} }],
    });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_batch');
  });

  it('rejects more than 25 requests', async () => {
    const client = mockClient();
    const requests = Array.from({ length: 26 }, (_, i) => ({
      method: 'POST' as const,
      path: `/wp/v2/posts/${i + 1}`,
      body: {},
    }));
    const result = await batchTool(client).handler({ requests });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
