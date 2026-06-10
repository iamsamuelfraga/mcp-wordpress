import { describe, it, expect, vi } from 'vitest';
import { usersCreateTool } from '../../../src/tools/users/create.js';
import type { WPClient } from '../../../src/wp-client.js';

const created = {
  id: 99,
  name: 'New',
  slug: 'new',
  url: '',
  description: '',
  link: '',
  roles: ['subscriber'],
};

function mockClient(): WPClient {
  return {
    request: vi.fn().mockResolvedValue(created),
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

describe('wp_users_create', () => {
  it('creates a user', async () => {
    const client = mockClient();
    const result = await usersCreateTool(client).handler({
      username: 'new',
      email: 'n@x.com',
      password: 'strong-pass-123!@',
    });
    expect(result.ok).toBe(true);
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/users');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toMatchObject({ username: 'new', email: 'n@x.com' });
  });

  it('requires write-safe', async () => {
    const client = mockClient();
    await usersCreateTool(client).handler({
      username: 'x',
      email: 'x@x.com',
      password: 'abcdefghij1!',
    });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('write-safe');
  });

  it('audits create', async () => {
    const client = mockClient();
    await usersCreateTool(client).handler({
      username: 'x',
      email: 'x@x.com',
      password: 'abcdefghij1!',
    });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_users_create');
  });

  it('rejects invalid email', async () => {
    const client = mockClient();
    const result = await usersCreateTool(client).handler({
      username: 'x',
      email: 'not-an-email',
      password: 'abc',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
