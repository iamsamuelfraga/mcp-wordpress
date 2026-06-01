export interface WPPage {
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
  parent: number;
  menu_order: number;
  meta?: Record<string, unknown>;
  template?: string;
}

export interface NormalizedPage {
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
  featured_media_id: number | null;
  parent_id: number | null;
  menu_order: number;
  template: string;
}

export function normalizePage(
  page: WPPage,
  opts: { includeContent?: boolean } = {}
): NormalizedPage {
  return {
    id: page.id,
    date: page.date,
    modified: page.modified,
    slug: page.slug,
    status: page.status,
    link: page.link,
    title: page.title?.rendered ?? '',
    excerpt: page.excerpt?.rendered ?? '',
    content: opts.includeContent ? (page.content?.rendered ?? '') : null,
    author_id: page.author,
    featured_media_id: page.featured_media || null,
    parent_id: page.parent || null,
    menu_order: page.menu_order ?? 0,
    template: page.template ?? '',
  };
}
