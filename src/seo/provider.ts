// src/seo/provider.ts

export type SEOProviderName = 'bridge' | 'yoast' | 'rankmath' | 'null';

export interface SEORobots {
  noindex?: boolean;
  nofollow?: boolean;
  noarchive?: boolean;
  nosnippet?: boolean;
  noimageindex?: boolean;
}

export interface SEOMeta {
  title?: string;
  description?: string;
  og_title?: string;
  og_description?: string;
  og_image?: string;
  og_type?: 'article' | 'website';
  twitter_card?: 'summary' | 'summary_large_image';
  canonical?: string;
  robots?: SEORobots;
  json_ld_article?: Record<string, unknown>;
  focus_keyword?: string;
}

export interface SEOCapabilities {
  supports_json_ld: boolean;
  supports_robots_per_post: boolean;
  supports_canonical_override: boolean;
  supports_breadcrumbs: boolean;
  notes: string[];
}

export interface SEOProvider {
  readonly name: SEOProviderName;
  capabilities(): SEOCapabilities;
  getMeta(postId: number): Promise<SEOMeta>;
  setMeta(postId: number, meta: Partial<SEOMeta>): Promise<SEOMeta>;
}
