import { describe, it, expect, vi } from 'vitest';
import { usersDeleteTool } from '../../../src/tools/users/delete.js';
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

describe('wp_users_delete', () => {
  it('requires confirm token format DELETE_USER_<id>', async () => {
    const client = mockClient();
    const result = await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'WRONG' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('confirm_required');
  });

  it('deletes with correct confirm and reassign', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/5');
    expect(call[1].method).toBe('DELETE');
    expect(call[1].query).toMatchObject({ force: true, reassign: 1 });
  });

  it('requires hard-delete tier', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('hard-delete');
  });

  it('audits', async () => {
    const client = mockClient();
    await usersDeleteTool(client).handler({ id: 5, reassign: 1, confirm: 'DELETE_USER_5' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_users_delete');
  });
});
