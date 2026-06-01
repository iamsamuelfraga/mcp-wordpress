// src/tools/media/helpers/normalize.ts

export interface WPMedia {
  id: number;
  date: string;
  modified: string;
  slug: string;
  status: string;
  type: string;
  link: string;
  title: { rendered: string };
  author: number;
  alt_text: string;
  caption: { rendered: string };
  description: { rendered: string };
  media_type: string;
  mime_type: string;
  source_url: string;
  media_details?: {
    width?: number;
    height?: number;
    file?: string;
    filesize?: number;
    sizes?: Record<
      string,
      { source_url: string; width: number; height: number; mime_type: string }
    >;
  };
  post?: number | null;
}

export interface NormalizedMedia {
  id: number;
  date: string;
  modified: string;
  slug: string;
  link: string;
  title: string;
  alt_text: string;
  caption: string;
  description: string;
  media_type: string;
  mime_type: string;
  source_url: string;
  width: number | null;
  height: number | null;
  filesize: number | null;
  thumbnails: Array<{ size: string; url: string; width: number; height: number }>;
  attached_to_post_id: number | null;
}

export function normalizeMedia(m: WPMedia): NormalizedMedia {
  const sizes = m.media_details?.sizes ?? {};
  return {
    id: m.id,
    date: m.date,
    modified: m.modified,
    slug: m.slug,
    link: m.link,
    title: m.title?.rendered ?? '',
    alt_text: m.alt_text ?? '',
    caption: m.caption?.rendered ?? '',
    description: m.description?.rendered ?? '',
    media_type: m.media_type,
    mime_type: m.mime_type,
    source_url: m.source_url,
    width: m.media_details?.width ?? null,
    height: m.media_details?.height ?? null,
    filesize: m.media_details?.filesize ?? null,
    thumbnails: Object.entries(sizes).map(([size, info]) => ({
      size,
      url: info.source_url,
      width: info.width,
      height: info.height,
    })),
    attached_to_post_id: m.post ?? null,
  };
}
