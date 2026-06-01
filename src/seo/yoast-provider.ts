import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

interface YoastMetaResponse {
  yoast_head_json?: {
    title?: string;
    description?: string;
    og_title?: string;
    og_description?: string;
    og_image?: Array<{ url: string }>;
    canonical?: string;
    robots?: { index?: string; follow?: string };
    twitter_card?: string;
  };
  meta?: Record<string, unknown>;
}

const YOAST_META_KEYS: Record<keyof SEOMeta, string | null> = {
  title: 'yoast_wpseo_title',
  description: 'yoast_wpseo_metadesc',
  og_title: 'yoast_wpseo_opengraph-title',
  og_description: 'yoast_wpseo_opengraph-description',
  og_image: 'yoast_wpseo_opengraph-image',
  og_type: null,
  twitter_card: null,
  canonical: 'yoast_wpseo_canonical',
  robots: null,
  json_ld_article: null,
  focus_keyword: 'yoast_wpseo_focuskw',
};

export class YoastProvider implements SEOProvider {
  readonly name = 'yoast' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: false,
      supports_canonical_override: true,
      supports_breadcrumbs: true,
      notes: [
        'YoastProvider: limited write support — only meta keys exposed by Yoast for editing via REST are writable. JSON-LD and per-post robots are managed by Yoast directly and not accessible from our tools.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<YoastMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const head = post.yoast_head_json ?? {};
    const meta = (post.meta ?? {}) as Record<string, unknown>;

    const result: SEOMeta = {};
    if (typeof meta.yoast_wpseo_title === 'string') result.title = meta.yoast_wpseo_title;
    else if (head.title) result.title = head.title;
    if (typeof meta.yoast_wpseo_metadesc === 'string') result.description = meta.yoast_wpseo_metadesc;
    else if (head.description) result.description = head.description;
    if (typeof meta['yoast_wpseo_opengraph-title'] === 'string') result.og_title = meta['yoast_wpseo_opengraph-title'] as string;
    else if (head.og_title) result.og_title = head.og_title;
    if (typeof meta['yoast_wpseo_opengraph-description'] === 'string') result.og_description = meta['yoast_wpseo_opengraph-description'] as string;
    else if (head.og_description) result.og_description = head.og_description;
    if (typeof meta['yoast_wpseo_opengraph-image'] === 'string') result.og_image = meta['yoast_wpseo_opengraph-image'] as string;
    else if (head.og_image && head.og_image[0]?.url) result.og_image = head.og_image[0].url;
    if (typeof meta.yoast_wpseo_canonical === 'string') result.canonical = meta.yoast_wpseo_canonical;
    else if (head.canonical) result.canonical = head.canonical;
    if (typeof meta.yoast_wpseo_focuskw === 'string') result.focus_keyword = meta.yoast_wpseo_focuskw;
    return result;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      const yoastKey = YOAST_META_KEYS[field as keyof SEOMeta];
      if (yoastKey) body[yoastKey] = value;
    }
    if (Object.keys(body).length === 0) {
      return this.getMeta(postId);
    }
    await this.client.request<unknown>(`/wp/v2/posts/${postId}`, {
      method: 'POST',
      body: { meta: body },
      cacheInvalidatePrefixes: ['/wp/v2/posts'],
    });
    return this.getMeta(postId);
  }
}
