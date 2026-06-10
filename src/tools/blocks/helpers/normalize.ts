export interface WPBlock {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string; raw?: string };
  content: { rendered: string; raw?: string; protected: boolean };
  meta?: Record<string, unknown>;
}

export interface NormalizedBlock {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  link: string;
  title: string;
  content: string;
}

export function normalizeBlock(
  b: WPBlock,
  opts: { includeContent?: boolean } = {}
): NormalizedBlock {
  return {
    id: b.id,
    date: b.date,
    modified: b.modified,
    slug: b.slug,
    status: b.status,
    link: b.link,
    title: b.title?.rendered ?? '',
    content: opts.includeContent ? (b.content?.rendered ?? '') : '',
  };
}
