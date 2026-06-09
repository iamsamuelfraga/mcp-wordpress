const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&nbsp;': ' ',
};

function decodeEntities(input: string): string {
  return input
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (m) => ENTITY_MAP[m] ?? m)
    .replace(/&#(\d+);/g, (_m, code: string) => {
      const n = parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _m;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _m;
    });
}

export function stripHtml(html: string): string {
  // Remove script and style blocks (including content) first.
  const withoutScriptsStyles = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  // Replace all tags with a space so words don't fuse across block boundaries.
  const withoutTags = withoutScriptsStyles.replace(/<[^>]*>/g, ' ');
  // Collapse whitespace BEFORE decoding entities, so &nbsp; preserves spaces.
  const collapsed = withoutTags.replace(/\s+/g, ' ').trim();
  // Decode entities last (so &nbsp; becomes a regular space that's not collapsed).
  return decodeEntities(collapsed);
}

export function extractParagraphs(html: string): string[] {
  const out: string[] = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    out.push(stripHtml(match[1] ?? ''));
  }
  return out.filter((p) => p.length > 0);
}

export interface ExtractedHeading {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
}

export function extractHeadings(html: string): ExtractedHeading[] {
  const out: ExtractedHeading[] = [];
  const re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const level = parseInt(match[1] ?? '1', 10) as ExtractedHeading['level'];
    const text = stripHtml(match[2] ?? '');
    if (text.length > 0) {
      out.push({ level, text });
    }
  }
  return out;
}
