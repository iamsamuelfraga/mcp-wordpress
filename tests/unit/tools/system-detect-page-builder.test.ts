// tests/unit/tools/system-detect-page-builder.test.ts
import { describe, it, expect, vi } from 'vitest';
import { detectPageBuilderTool } from '../../../src/tools/system/detect-page-builder.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(infoResult: unknown, infoThrows?: Error): WPClient {
  return {
    request: vi.fn((path: string) => {
      if (path === '/mcp/v1/plugins') {
        if (infoThrows) return Promise.reject(infoThrows);
        return Promise.resolve(infoResult);
      }
      return Promise.resolve(null);
    }),
    logger: { error: vi.fn(), warn: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_detect_page_builder', () => {
  it('detects Elementor when active plugin file matches', async () => {
    const client = mockClient({
      active: [
        { file: 'elementor/elementor.php', name: 'Elementor', version: '3.20.0' },
        { file: 'classic-editor/classic-editor.php', name: 'Classic Editor', version: '1.6' },
      ],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        builders: Array<{ name: string; active: boolean; version: string | null }>;
        any_active: boolean;
        warning: string | null;
      };
      const elementor = data.builders.find((b) => b.name === 'Elementor');
      expect(elementor?.active).toBe(true);
      expect(elementor?.version).toBe('3.20.0');
      expect(data.any_active).toBe(true);
      expect(data.warning).toContain('Elementor');
    }
  });

  it('detects Divi via theme name (page builder bundled with the theme)', async () => {
    const client = mockClient({
      active: [{ file: 'divi-builder/divi-builder.php', name: 'Divi Builder', version: '4.20' }],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { any_active: boolean };
      expect(data.any_active).toBe(true);
    }
  });

  it('returns none-active when no page builder is installed', async () => {
    const client = mockClient({
      active: [{ file: 'akismet/akismet.php', name: 'Akismet', version: '5.1' }],
    });
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        any_active: boolean;
        warning: string | null;
        builders: Array<{ active: boolean }>;
      };
      expect(data.any_active).toBe(false);
      expect(data.warning).toBeNull();
      expect(data.builders.every((b) => !b.active)).toBe(true);
    }
  });

  it('returns informative response when bridge plugin is not installed', async () => {
    const { WPError } = await import('../../../src/utils/errors.js');
    const client = mockClient(undefined, new WPError('not_found', 'no route', {}, 404));
    const result = await detectPageBuilderTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { bridge_required: boolean; message: string };
      expect(data.bridge_required).toBe(true);
      expect(data.message).toContain('mcp-wordpress-bridge');
    }
  });

  it('requires read tier', async () => {
    const client = mockClient({ active: [] });
    await detectPageBuilderTool(client).handler({});
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });
});
