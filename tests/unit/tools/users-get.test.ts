import { describe, it, expect, vi } from 'vitest';
import { usersGetTool } from '../../../src/tools/users/get.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 1,
  name: 'Admin',
  slug: 'admin',
  url: '',
  description: '',
  link: '',
  email: 'a@x.com',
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

describe('wp_users_get', () => {
  it('returns user with email in edit context', async () => {
    const client = mockClient(sample);
    const result = await usersGetTool(client).handler({ id: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { email: string };
      expect(data.email).toBe('a@x.com');
    }
  });

  it('calls /wp/v2/users/{id}', async () => {
    const client = mockClient(sample);
    await usersGetTool(client).handler({ id: 1 });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users/1');
  });

  it('requires read', async () => {
    const client = mockClient(sample);
    await usersGetTool(client).handler({ id: 1 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
