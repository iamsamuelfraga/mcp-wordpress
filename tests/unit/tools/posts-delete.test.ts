import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { postsDeleteTool } from '../../../src/tools/posts/delete.js';

interface RequestCall {
  0: string;
  1: {
    method?: string;
    query?: Record<string, unknown>;
  };
}

interface AuditEntry {
  tool: string;
}

function mockClient(result: unknown = { deleted: false, id: 99 }): WPClient {
  return {
    request: vi.fn().mockResolvedValue(result),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
    audit: { write: vi.fn().mockResolvedValue(undefined) },
    config: { mode: 'safe' },
  } as unknown as WPClient;
}

describe('wp_posts_delete', () => {
  it('soft delete (to trash) by default', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99 });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/posts/99');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: false });
  });

  it('requires delete-trash tier by default', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({ id: 99 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('delete-trash');
  });

  it('force=true requires hard-delete tier and confirm token', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({
      id: 99,
      force: true,
      confirm: 'DELETE_PERMANENTLY_99',
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ force: true });
  });

  it('force=true without correct confirm token errors confirm_required', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99, force: true, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('force=true without confirm at all errors confirm_required', async () => {
    const client = mockClient();
    const result = await postsDeleteTool(client).handler({ id: 99, force: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('audits the delete', async () => {
    const client = mockClient();
    await postsDeleteTool(client).handler({ id: 99 });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    const entry = audit.write.mock.calls[0][0] as AuditEntry;
    expect(entry.tool).toBe('wp_posts_delete');
  });
});
