import { describe, it, expect, vi } from 'vitest';
import { BridgeProvider } from '../../../src/seo/bridge-provider.js';
import type { WPClient } from '../../../src/wp-client.js';

function mockClient(
  getResult: unknown = { post_id: 1, meta: {} },
  postResult: unknown = { post_id: 1, meta: {} }
): WPClient {
  return {
    request: vi.fn((_path: string, opts?: { method?: string }) =>
      Promise.resolve(opts?.method === 'POST' ? postResult : getResult)
    ),
    logger: { error: vi.fn() },
  } as unknown as WPClient;
}

describe('BridgeProvider', () => {
  it('name=bridge', () => {
    expect(new BridgeProvider(mockClient()).name).toBe('bridge');
  });

  it('capabilities support all features', () => {
    const c = new BridgeProvider(mockClient()).capabilities();
    expect(c.supports_json_ld).toBe(true);
    expect(c.supports_robots_per_post).toBe(true);
    expect(c.supports_canonical_override).toBe(true);
  });

  it('getMeta GETs /wp-json/mcp/v1/seo/{id}', async () => {
    const client = mockClient({
      post_id: 42,
      meta: { description: 'D', og_title: 'T', json_ld_article: { '@type': 'Article' } },
    });
    const p = new BridgeProvider(client);
    const m = await p.getMeta(42);
    expect(m.description).toBe('D');
    expect(m.og_title).toBe('T');
    expect(m.json_ld_article).toEqual({ '@type': 'Article' });
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/mcp/v1/seo/42');
  });

  it('setMeta POSTs to /wp-json/mcp/v1/seo/{id} with data envelope', async () => {
    const client = mockClient(
      { post_id: 42, meta: {} },
      { post_id: 42, meta: { description: 'New' } }
    );
    const p = new BridgeProvider(client);
    const m = await p.setMeta(42, { description: 'New' });
    expect(m.description).toBe('New');
    const req = (client as unknown as { request: ReturnType<typeof vi.fn> }).request;
    expect(req.mock.calls[0][0]).toBe('/mcp/v1/seo/42');
    expect(req.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: { data: { description: 'New' } },
    });
  });
});
