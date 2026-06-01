import type { WPClient } from '../wp-client.js';
import type { SEOCapabilities, SEOMeta, SEOProvider } from './provider.js';

const RM_META_KEYS: Record<keyof SEOMeta, string | null> = {
  title: 'rank_math_title',
  description: 'rank_math_description',
  og_title: 'rank_math_facebook_title',
  og_description: 'rank_math_facebook_description',
  og_image: 'rank_math_facebook_image',
  og_type: null,
  twitter_card: null,
  canonical: 'rank_math_canonical_url',
  robots: 'rank_math_robots',
  json_ld_article: null,
  focus_keyword: 'rank_math_focus_keyword',
};

interface PostMetaResponse {
  meta?: Record<string, unknown>;
}

export class RankMathProvider implements SEOProvider {
  readonly name = 'rankmath' as const;

  constructor(private readonly client: WPClient) {}

  capabilities(): SEOCapabilities {
    return {
      supports_json_ld: false,
      supports_robots_per_post: true,
      supports_canonical_override: true,
      supports_breadcrumbs: true,
      notes: [
        'RankMathProvider: writes to rank_math_* post meta. JSON-LD schema is managed by Rank Math directly and not accessible via our tools.',
      ],
    };
  }

  async getMeta(postId: number): Promise<SEOMeta> {
    const post = await this.client.request<PostMetaResponse>(`/wp/v2/posts/${postId}`, {
      query: { context: 'edit' },
    });
    const meta = (post.meta ?? {}) as Record<string, unknown>;
    const result: SEOMeta = {};
    for (const [field, rmKey] of Object.entries(RM_META_KEYS)) {
      if (!rmKey) continue;
      const value = meta[rmKey];
      if (typeof value === 'string' && value.length > 0) {
        (result as Record<string, unknown>)[field] = value;
      } else if (field === 'robots' && Array.isArray(value)) {
        const robots: Record<string, boolean> = {};
        for (const v of value) {
          if (typeof v === 'string') robots[v] = true;
        }
        result.robots = robots;
      }
    }
    return result;
  }

  async setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta> {
    const body: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(meta)) {
      if (value === undefined) continue;
      const rmKey = RM_META_KEYS[field as keyof SEOMeta];
      if (!rmKey) continue;
      if (field === 'robots' && typeof value === 'object' && value !== null) {
        body[rmKey] = Object.entries(value as Record<string, boolean>)
          .filter(([, on]) => on)
          .map(([flag]) => flag);
      } else {
        body[rmKey] = value;
      }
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
