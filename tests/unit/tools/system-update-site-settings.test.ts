import { describe, it, expect, vi } from 'vitest';
import { updateSiteSettingsTool } from '../../../src/tools/system/update-site-settings.js';
import type { WPClient } from '../../../src/wp-client.js';

const updated = { title: 'New title', description: 'desc', url: 'https://x.com' };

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

describe('wp_update_site_settings', () => {
  it('updates title', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'New title' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const call = req.mock.calls[0] as unknown as RequestCall;
    expect(call[0]).toBe('/wp/v2/settings');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toEqual({ title: 'New title' });
  });

  it('requires publish tier (site-wide change)', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'X' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    const calls = (modeGuard.require.mock.calls as Array<[string]>).map((c) => c[0]);
    expect(calls).toContain('publish');
  });

  it('audits', async () => {
    const client = mockClient();
    await updateSiteSettingsTool(client).handler({ title: 'X' });
    const audit = (client as unknown as { audit: { write: ReturnType<typeof vi.fn> } }).audit;
    expect((audit.write.mock.calls[0][0] as { tool: string }).tool).toBe('wp_update_site_settings');
  });

  it('rejects empty patch', async () => {
    const client = mockClient();
    const result = await updateSiteSettingsTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
