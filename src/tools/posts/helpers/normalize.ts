export interface WPPost {
  id: number;
  date: string;
  date_gmt?: string;
  modified: string;
  modified_gmt?: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string; raw?: string };
  content?: { rendered: string; raw?: string; protected: boolean };
  excerpt?: { rendered: string; raw?: string; protected: boolean };
  author: number;
  featured_media: number;
  categories?: number[];
  tags?: number[];
  meta?: Record<string, unknown>;
  sticky?: boolean;
  format?: string;
  template?: string;
}

export interface NormalizedPost {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  link: string;
  title: string;
  excerpt: string;
  content: string | null;
  author_id: number;
  category_ids: number[];
  tag_ids: number[];
  featured_media_id: number | null;
  sticky: boolean;
  format: string;
}

export function normalizePost(
  post: WPPost,
  opts: { includeContent?: boolean } = {}
): NormalizedPost {
  return {
    id: post.id,
    date: post.date,
    modified: post.modified,
    slug: post.slug,
    status: post.status,
    link: post.link,
    title: post.title?.rendered ?? '',
    excerpt: post.excerpt?.rendered ?? '',
    content: opts.includeContent ? (post.content?.rendered ?? '') : null,
    author_id: post.author,
    category_ids: post.categories ?? [],
    tag_ids: post.tags ?? [],
    featured_media_id: post.featured_media || null,
    sticky: post.sticky ?? false,
    format: post.format ?? 'standard',
  };
}
