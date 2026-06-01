export interface WPTerm {
  id: number;
  count: number;
  description: string;
  link: string;
  name: string;
  slug: string;
  taxonomy: string;
  parent?: number;
  meta?: Record<string, unknown>;
}

export interface NormalizedTerm {
  id: number;
  name: string;
  slug: string;
  description: string;
  link: string;
  taxonomy: string;
  post_count: number;
  parent_id: number | null;
}

export function normalizeTerm(t: WPTerm): NormalizedTerm {
  return {
    id: t.id,
    name: t.name,
    slug: t.slug,
    description: t.description,
    link: t.link,
    taxonomy: t.taxonomy,
    post_count: t.count,
    parent_id: t.parent ? t.parent : null,
  };
}
