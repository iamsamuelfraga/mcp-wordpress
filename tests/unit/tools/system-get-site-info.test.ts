// tests/unit/tools/system-get-site-info.test.ts
import { describe, it, expect, vi } from 'vitest';
import { getSiteInfoTool } from '../../../src/tools/system/get-site-info.js';
import type { WPClient } from '../../../src/wp-client.js';

const sampleRoot = {
  name: 'My Site',
  description: 'Just another WordPress site',
  url: 'https://example.com',
  home: 'https://example.com',
  gmt_offset: 0,
  timezone_string: 'Europe/Madrid',
  namespaces: ['wp/v2', 'mcp/v1'],
  site_logo: 42,
  site_icon: 0,
};

const sampleSettings = {
  title: 'My Site',
  description: 'Just another WordPress site',
  url: 'https://example.com',
  email: 'admin@example.com',
  timezone: 'Europe/Madrid',
  date_format: 'F j, Y',
  time_format: 'g:i a',
  start_of_week: 1,
  language: 'es_ES',
  use_smilies: true,
  default_category: 1,
  default_post_format: '0',
  posts_per_page: 10,
  default_ping_status: 'open',
  default_comment_status: 'open',
};

function mockClient(
  rootResult: unknown,
  settingsResult: unknown,
  settingsThrows?: Error
): WPClient {
  return {
    request: vi.fn((path: string) => {
      if (path === '/wp/v2/settings') {
        if (settingsThrows) return Promise.reject(settingsThrows);
        return Promise.resolve(settingsResult);
      }
      return Promise.resolve(rootResult);
    }),
    config: { wp: { url: 'https://example.com' } },
    logger: { error: vi.fn(), warn: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_get_site_info', () => {
  it('returns combined site info from root + settings', async () => {
    const client = mockClient(sampleRoot, sampleSettings);
    const result = await getSiteInfoTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        title: string;
        description: string;
        url: string;
        timezone: string;
        language: string | null;
        posts_per_page: number;
        sitemap_url: string;
      };
      expect(data.title).toBe('My Site');
      expect(data.description).toBe('Just another WordPress site');
      expect(data.url).toBe('https://example.com');
      expect(data.timezone).toBe('Europe/Madrid');
      expect(data.language).toBe('es_ES');
      expect(data.posts_per_page).toBe(10);
      expect(data.sitemap_url).toBe('https://example.com/wp-sitemap.xml');
    }
  });

  it('still returns basic info when settings endpoint requires more permissions and fails', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(sampleRoot, undefined, new WPError('forbidden', 'no'));
    const result = await getSiteInfoTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        title: string;
        url: string;
        language: string | null;
        admin_email: string | null;
      };
      expect(data.title).toBe('My Site');
      expect(data.url).toBe('https://example.com');
      expect(data.language).toBeNull();
      expect(data.admin_email).toBeNull();
    }
  });

  it('requires read tier', async () => {
    const client = mockClient(sampleRoot, sampleSettings);
    await getSiteInfoTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
