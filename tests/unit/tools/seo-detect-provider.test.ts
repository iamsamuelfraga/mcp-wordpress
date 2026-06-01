import { describe, it, expect, vi } from 'vitest';
import { seoDetectProviderTool } from '../../../src/tools/seo/detect-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(providerName: 'bridge' | 'yoast' | 'rankmath' | 'null'): WPClient {
  const seoProvider = {
    name: providerName,
    capabilities: () => ({
      supports_json_ld: providerName === 'bridge',
      supports_robots_per_post: providerName !== 'null',
      supports_canonical_override: providerName !== 'null',
      supports_breadcrumbs: providerName === 'yoast' || providerName === 'rankmath',
      notes: [`${providerName} active`],
    }),
    getMeta: vi.fn(),
    setMeta: vi.fn(),
  };
  return {
    getSeoProvider: vi.fn().mockResolvedValue(seoProvider),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_detect_provider', () => {
  it('reports the active provider', async () => {
    const client = mockClient('bridge');
    const result = await seoDetectProviderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { provider: string; capabilities: { supports_json_ld: boolean } };
      expect(data.provider).toBe('bridge');
      expect(data.capabilities.supports_json_ld).toBe(true);
    }
  });

  it('reports null when no plugin detected', async () => {
    const client = mockClient('null');
    const result = await seoDetectProviderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { provider: string };
      expect(data.provider).toBe('null');
    }
  });

  it('requires read tier only', async () => {
    const client = mockClient('bridge');
    await seoDetectProviderTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
