import { describe, it, expect, vi } from 'vitest';
import { usersListTool } from '../../../src/tools/users/list.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 1,
  name: 'Admin',
  slug: 'admin',
  url: '',
  description: '',
  link: '',
  roles: ['administrator'],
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
  1: { query: Record<string, unknown> };
}

describe('wp_users_list', () => {
  it('returns normalized users', async () => {
    const client = mockClient([sample]);
    const result = await usersListTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { users: Array<{ id: number; roles: string[] }> };
      expect(data.users[0].roles).toContain('administrator');
    }
  });

  it('forwards search and roles', async () => {
    const client = mockClient([]);
    await usersListTool(client).handler({ search: 'sam', roles: ['editor'] });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[1].query).toMatchObject({ search: 'sam', roles: 'editor' });
  });

  it('requires read', async () => {
    const client = mockClient([]);
    await usersListTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
