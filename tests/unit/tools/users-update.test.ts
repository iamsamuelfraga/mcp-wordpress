import { describe, it, expect, vi } from 'vitest';
import { usersUpdateTool } from '../../../src/tools/users/update.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = {
  id: 5,
  name: 'Updated',
  slug: 'updated',
  url: '',
  description: '',
  link: '',
  roles: ['editor'],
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

describe('wp_users_update', () => {
  it('updates name only', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, name: 'Updated' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/5');
    expect(call[1].body).toEqual({ name: 'Updated' });
  });

  it('changes role', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, roles: ['editor'] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].body).toEqual({ roles: ['editor'] });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await usersUpdateTool(client).handler({ id: 5, name: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('rejects no fields besides id', async () => {
    const client = mockClient();
    const result = await usersUpdateTool(client).handler({ id: 5 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
