import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

const META_PREFIX = '_mcp_seo_';

const FIELD_KEYS: Array<keyof SEOMeta> = [
  'title',
  'description',
  'og_title',
  'og_description',
  'og_image',
  'og_type',
  'twitter_card',
  'canonical',
  'focus_keyword',
];

interface WPPostMetaResponse {
  id: number;
  meta?: Record<string, unknown>;
}

export class NullProvider implements SEOProvider {
  readonly name = 'null' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: false,
      supports_canonical_override: false,
      supports_breadcrumbs: false,
      notes: [
        'NullProvider: no SEO plugin (Yoast / RankMath / MCP Bridge) detected. Meta is persisted to post_meta with the _mcp_seo_* prefix but no rendering into <head> happens until the mcp-wordpress-bridge companion plugin is installed.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<WPPostMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const meta = post.meta ?? {};
    const out: SEOMeta = {};
    for (const field of FIELD_KEYS) {
      const value = meta[`${META_PREFIX}${field}`];
      if (typeof value === 'string' && value.length > 0) {
        (out as Record<string, unknown>)[field] = value;
      }
    }
    return out;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      body[`${META_PREFIX}${field}`] = value;
    }
    await this.client.request<WPPostMetaResponse>(`/wp/v2/posts/${postId}`, {
      method: 'POST',
      body: { meta: body },
      cacheInvalidatePrefixes: ['/wp/v2/posts'],
    });
    return this.getMeta(postId);
  }
}
