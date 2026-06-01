// tests/unit/tools/health-check.test.ts
import { describe, it, expect, vi } from 'vitest';
import type { WPClient } from '../../../src/wp-client.js';
import { healthCheckTool } from '../../../src/tools/system/health-check.js';

function mockClient(getResult: unknown): WPClient {
  return {
    request: vi.fn().mockResolvedValue(getResult),
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    config: { wp: { url: 'https://example.com' }, mode: 'safe' },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_health_check', () => {
  it('returns ok with site info on success', async () => {
    const client = mockClient({
      name: 'Test Site',
      description: 'A test',
      url: 'https://example.com',
      home: 'https://example.com',
      gmt_offset: 0,
      timezone_string: 'UTC',
      namespaces: ['wp/v2', 'mcp/v1'],
      authentication: {},
    });
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({
        url: 'https://example.com',
        title: 'Test Site',
        rest_api: { reachable: true },
        bridge: { installed: true },
      });
    }
  });

  it('reports bridge not installed when mcp/v1 namespace missing', async () => {
    const client = mockClient({
      name: 'Test Site',
      url: 'https://example.com',
      namespaces: ['wp/v2'],
    });
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((result.data as { bridge: { installed: boolean } }).bridge.installed).toBe(false);
    }
  });

  it('returns auth_failed when request throws WPError', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = {
      request: vi.fn().mockRejectedValue(new WPError('auth_failed', 'no')),
      logger: { error: vi.fn() },
    } as unknown as WPClient;
    const tool = healthCheckTool(client);
    const result = await tool.handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('auth_failed');
  });
});
