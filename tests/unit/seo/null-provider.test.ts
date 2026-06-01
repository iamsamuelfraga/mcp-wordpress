import { describe, it, expect, vi } from 'vitest';
import { NullProvider } from '../../../src/seo/null-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(stored: Record<string, unknown> = {}): WPClient {
  const meta = { ...stored };
  return {
    request: vi.fn(
      (_path: string, opts?: { method?: string; body?: { meta?: Record<string, unknown> } }) => {
        if (opts?.method === 'POST') {
          Object.assign(meta, opts.body?.meta ?? {});
          return Promise.resolve({ id: 1, meta });
        }
        return Promise.resolve({ id: 1, meta });
      }
    ),
    logger: { warn: vi.fn(), error: vi.fn() },
  } as unknown as WPClient;
}

describe('NullProvider', () => {
  it('reports name=null', () => {
    const p = new NullProvider({} as unknown as WPClient);
    expect(p.name).toBe('null');
  });

  it('capabilities indicate no rendering and include a notes warning', () => {
    const p = new NullProvider({} as unknown as WPClient);
    const c = p.capabilities();
    expect(c.supports_json_ld).toBe(false);
    expect(c.supports_robots_per_post).toBe(false);
    expect(c.notes.join(' ')).toMatch(/no rendering/i);
  });

  it('setMeta writes _mcp_seo_* keys to post meta', async () => {
    const client = mockClient();
    const p = new NullProvider(client);
    await p.setMeta(42, { description: 'A description', og_title: 'OG' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    const postCall = req.mock.calls.find(
      (c: unknown[]) => (c[1] as { method?: string } | undefined)?.method === 'POST'
    );
    expect(postCall).toBeDefined();
    expect(postCall?.[0]).toBe('/wp/v2/posts/42');
    const body = (postCall?.[1] as { body: { meta: Record<string, unknown> } }).body;
    expect(body.meta._mcp_seo_description).toBe('A description');
    expect(body.meta._mcp_seo_og_title).toBe('OG');
  });

  it('getMeta reads _mcp_seo_* keys back into the SEOMeta shape', async () => {
    const client = mockClient({
      _mcp_seo_description: 'D',
      _mcp_seo_og_title: 'T',
      _mcp_seo_focus_keyword: 'kw',
    });
    const p = new NullProvider(client);
    const m = await p.getMeta(42);
    expect(m.description).toBe('D');
    expect(m.og_title).toBe('T');
    expect(m.focus_keyword).toBe('kw');
  });
});
