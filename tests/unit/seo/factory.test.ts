import { describe, it, expect, vi } from 'vitest';
import { detectSEOProvider, createSEOProvider } from '../../../src/seo/factory.js';
import type { WPClient } from '../../../src/wp-client.js';
import type { AppConfig } from '../../../src/config.js';

function mockClient(rootResponse: { namespaces?: string[] }): WPClient {
  return {
    request: vi.fn().mockResolvedValue(rootResponse),
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  } as unknown as WPClient;
}

const baseConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  wp: { url: 'https://example.com', user: 'admin', appPassword: 'x' },
  mode: 'safe',
  toolsets: new Set(['system', 'posts', 'pages', 'media', 'taxonomies', 'search', 'seo', 'bulk']),
  rateLimitRps: 10,
  cacheTtlSeconds: 300,
  logLevel: 'info',
  auditLogPath: '/tmp/audit.log',
  seoProvider: 'auto',
  timeoutMs: 30000,
  ...overrides,
});

describe('detectSEOProvider', () => {
  it('prefers bridge when mcp/v1 namespace present', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1', 'yoast/v1'] });
    expect(await detectSEOProvider(client)).toBe('bridge');
  });

  it('falls back to yoast when bridge absent and yoast namespace present', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'yoast/v1'] });
    expect(await detectSEOProvider(client)).toBe('yoast');
  });

  it('falls back to rankmath when bridge and yoast absent', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'rankmath/v1'] });
    expect(await detectSEOProvider(client)).toBe('rankmath');
  });

  it('returns null when no SEO plugin namespace is present', async () => {
    const client = mockClient({ namespaces: ['wp/v2'] });
    expect(await detectSEOProvider(client)).toBe('null');
  });

  it('returns null when probe fails', async () => {
    const client = {
      request: vi.fn().mockRejectedValue(new Error('boom')),
      logger: { warn: vi.fn() },
    } as unknown as WPClient;
    expect(await detectSEOProvider(client)).toBe('null');
  });
});

describe('createSEOProvider', () => {
  it('respects SEO_PROVIDER=bridge override', async () => {
    const client = mockClient({ namespaces: ['wp/v2'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'bridge' }));
    expect(p.name).toBe('bridge');
  });

  it('respects SEO_PROVIDER=null override', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'null' }));
    expect(p.name).toBe('null');
  });

  it('SEO_PROVIDER=auto picks bridge when available', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'mcp/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'auto' }));
    expect(p.name).toBe('bridge');
  });

  it('SEO_PROVIDER=auto picks yoast when bridge absent', async () => {
    const client = mockClient({ namespaces: ['wp/v2', 'yoast/v1'] });
    const p = await createSEOProvider(client, baseConfig({ seoProvider: 'auto' }));
    expect(p.name).toBe('yoast');
  });
});
