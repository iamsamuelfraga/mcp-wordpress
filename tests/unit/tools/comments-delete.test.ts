import { describe, it, expect, vi } from 'vitest';
import { commentsDeleteTool } from '../../../src/tools/comments/delete.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue({ deleted: true }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

interface RequestCall {
  0: string;
  1: { method: string; query: Record<string, unknown> };
}

describe('wp_comments_delete', () => {
  it('trashes by default', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({ id: 10 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/comments/10');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('force=true requires hard-delete + confirm', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({
      id: 10,
      force: true,
      confirm: 'DELETE_PERMANENTLY_10',
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });

  it('force without correct confirm errors confirm_required', async () => {
    const client = mockClient();
    const result = await commentsDeleteTool(client).handler({
      id: 10,
      force: true,
      confirm: 'NOPE',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits', async () => {
    const client = mockClient();
    await commentsDeleteTool(client).handler({ id: 10 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_comments_delete');
  });
});
