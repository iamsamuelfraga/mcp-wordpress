export interface WPComment {
  id: number;
  post: number;
  parent: number;
  author: number;
  author_name: string;
  author_email?: string;
  author_url: string;
  author_user_agent?: string;
  author_ip?: string;
  date: string;
  date_gmt?: string;
  content: { rendered: string; raw?: string };
  status: string;
  type: string;
  link: string;
  meta?: Record<string, unknown>;
}

export interface NormalizedComment {
  id: number;
  post_id: number;
  parent_id: number | null;
  author_id: number;
  author_name: string;
  author_email: string | null;
  author_url: string;
  date: string;
  content: string;
  status: string;
  type: string;
  link: string;
}

export function normalizeComment(c: WPComment): NormalizedComment {
  return {
    id: c.id,
    post_id: c.post,
    parent_id: c.parent || null,
    author_id: c.author,
    author_name: c.author_name,
    author_email: c.author_email ?? null,
    author_url: c.author_url,
    date: c.date,
    content: c.content?.rendered ?? '',
    status: c.status,
    type: c.type,
    link: c.link,
  };
}
