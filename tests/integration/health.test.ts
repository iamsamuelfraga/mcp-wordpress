// tests/integration/health.test.ts
import { describe, it, expect, beforeAll } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { WPClient } from '../../src/wp-client.js';
import { healthCheckTool } from '../../src/tools/system/health-check.js';
import { postsListTool } from '../../src/tools/posts/list.js';

describe('integration: health + posts list against real WP', () => {
  let client: WPClient;

  beforeAll(() => {
    const required = ['WP_URL', 'WP_USER', 'WP_APP_PASSWORD'];
    for (const k of required) {
      if (!process.env[k]) {
        throw new Error(
          `Set ${k} before running integration tests. See tests/integration/wp-seed.sh.`
        );
      }
    }
    const cfg = loadConfig();
    client = new WPClient(cfg);
  });

  it('wp_health_check connects and reports REST API', async () => {
    const result = await healthCheckTool(client).handler({});
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        rest_api: { reachable: boolean; namespaces: string[] };
        title: string | null;
      };
      expect(data.rest_api.reachable).toBe(true);
      expect(data.rest_api.namespaces).toContain('wp/v2');
      expect(data.title).toBeTruthy();
    }
  });

  it('wp_posts_list returns posts (may be empty on a fresh install)', async () => {
    const result = await postsListTool(client).handler({ per_page: 5 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { posts: unknown[]; count: number };
      expect(Array.isArray(data.posts)).toBe(true);
      expect(data.count).toBeGreaterThanOrEqual(0);
    }
  });
});
