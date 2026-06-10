export interface LinkCandidate {
  id: number;
  title: string;
  excerpt: string;
  link: string;
  date: string;
}

export interface LinkSuggestion {
  post_id: number;
  title: string;
  url: string;
  score: number;
  suggested_anchor: string;
  reason: string;
}

interface RankOptions {
  excludePostId?: number;
  limit?: number;
}

const TITLE_WEIGHT = 3;
const EXCERPT_WEIGHT = 1;
const RECENCY_WEIGHT = 0.5;

function countMatches(text: string, keyword: string): number {
  if (!text || !keyword) return 0;
  const hay = text.toLowerCase();
  const needle = keyword.toLowerCase();
  let count = 0;
  let pos = 0;
  while ((pos = hay.indexOf(needle, pos)) !== -1) {
    count += 1;
    pos += needle.length;
  }
  return count;
}

function recencyBoost(dateIso: string): number {
  const date = new Date(dateIso).getTime();
  if (Number.isNaN(date)) return 0;
  const ageDays = (Date.now() - date) / (1000 * 60 * 60 * 24);
  if (ageDays < 30) return 1;
  if (ageDays < 90) return 0.7;
  if (ageDays < 365) return 0.4;
  return 0.1;
}

function suggestedAnchor(title: string, keyword: string): string {
  // Try to extract a short phrase from the title that includes the keyword;
  // otherwise fall back to the keyword itself capitalized like the title.
  const lowerTitle = title.toLowerCase();
  const lowerKw = keyword.toLowerCase();
  if (lowerTitle.includes(lowerKw)) {
    const words = title.split(/\s+/);
    const idx = words.findIndex((w) => w.toLowerCase().includes(lowerKw));
    if (idx !== -1) {
      const start = Math.max(0, idx - 1);
      const end = Math.min(words.length, idx + 3);
      return words.slice(start, end).join(' ');
    }
  }
  return keyword;
}

export function rankInternalLinkCandidates(
  candidates: LinkCandidate[],
  keyword: string,
  options: RankOptions = {}
): LinkSuggestion[] {
  const limit = options.limit ?? 10;
  const trimmedKw = keyword.trim();
  if (trimmedKw.length === 0) return [];

  const scored: LinkSuggestion[] = [];
  for (const c of candidates) {
    if (options.excludePostId !== undefined && c.id === options.excludePostId) continue;
    const titleMatches = countMatches(c.title, trimmedKw);
    const excerptMatches = countMatches(c.excerpt, trimmedKw);
    if (titleMatches === 0 && excerptMatches === 0) continue;
    const baseScore = titleMatches * TITLE_WEIGHT + excerptMatches * EXCERPT_WEIGHT;
    const score = baseScore + RECENCY_WEIGHT * recencyBoost(c.date);
    const reasonParts: string[] = [];
    if (titleMatches > 0)
      reasonParts.push(`${titleMatches} title match${titleMatches > 1 ? 'es' : ''}`);
    if (excerptMatches > 0)
      reasonParts.push(`${excerptMatches} excerpt match${excerptMatches > 1 ? 'es' : ''}`);
    scored.push({
      post_id: c.id,
      title: c.title,
      url: c.link,
      score: Math.round(score * 100) / 100,
      suggested_anchor: suggestedAnchor(c.title, trimmedKw),
      reason: reasonParts.join(', '),
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
