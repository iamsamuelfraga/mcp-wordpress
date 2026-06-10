export interface WPUser {
  id: number;
  username?: string;
  name: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  url: string;
  description: string;
  link: string;
  locale?: string;
  nickname?: string;
  slug: string;
  registered_date?: string;
  roles?: string[];
  avatar_urls?: Record<string, string>;
}

export interface NormalizedUser {
  id: number;
  username: string | null;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  url: string;
  description: string;
  link: string;
  locale: string | null;
  nickname: string | null;
  slug: string;
  registered_date: string | null;
  roles: string[];
  avatar_url: string | null;
}

export function normalizeUser(u: WPUser): NormalizedUser {
  const avatar = u.avatar_urls
    ? (u.avatar_urls['96'] ?? Object.values(u.avatar_urls)[0] ?? null)
    : null;
  return {
    id: u.id,
    username: u.username ?? null,
    name: u.name,
    first_name: u.first_name ?? null,
    last_name: u.last_name ?? null,
    email: u.email ?? null,
    url: u.url,
    description: u.description,
    link: u.link,
    locale: u.locale ?? null,
    nickname: u.nickname ?? null,
    slug: u.slug,
    registered_date: u.registered_date ?? null,
    roles: u.roles ?? [],
    avatar_url: avatar,
  };
}
