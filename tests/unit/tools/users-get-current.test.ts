import { describe, it, expect, vi } from 'vitest';
import { usersGetCurrentTool } from '../../../src/tools/users/get-current.js';
import type { WPClient } from '../../../src/wp-client.js';

const sample = {
  id: 5,
  name: 'Me',
  slug: 'me',
  url: '',
  description: '',
  link: '',
  email: 'me@x.com',
  roles: ['administrator'],
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(sample),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_users_get_current', () => {
  it('calls /wp/v2/users/me and returns the user', async () => {
    const client = mockClient();
    const result = await usersGetCurrentTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { id: number };
      expect(data.id).toBe(5);
    }
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/wp/v2/users/me');
  });

  it('requires read', async () => {
    const client = mockClient();
    await usersGetCurrentTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
