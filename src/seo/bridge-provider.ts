import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

interface BridgeResponse {
  post_id: number;
  meta: SEOMeta;
}

export class BridgeProvider implements SEOProvider {
  readonly name = 'bridge' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: true,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: false,
      notes: ['BridgeProvider: using mcp-wordpress-bridge companion plugin (recommended).'],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const response = await this.client.request<BridgeResponse>(`/mcp/v1/seo/${postId}`);
    return response.meta ?? {};
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const response = await this.client.request<BridgeResponse>(`/mcp/v1/seo/${postId}`, {
      method: 'POST',
      body: { data: meta },
      cacheInvalidatePrefixes: ['/mcp/v1/seo', '/wp/v2/posts'],
    });
    return response.meta ?? {};
  }
}
