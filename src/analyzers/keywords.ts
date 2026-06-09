import { extractHeadings, extractParagraphs } from './html.js';
import { isStopword, type Language } from './stopwords.js';

export interface KeywordCount {
  word: string;
  count: number;
  density_percent: number;
}

export interface FocusKeywordStats {
  keyword: string;
  count: number;
  density_percent: number;
  present_in_title: boolean;
  present_in_first_paragraph: boolean;
  present_in_headings: boolean;
}

export interface KeywordsResult {
  language: Language;
  total_words: number;
  unique_words: number;
  top_keywords: KeywordCount[];
  focus_keyword_stats?: FocusKeywordStats;
}

export interface AnalyzeKeywordsOptions {
  limit?: number;
  focus_keyword?: string;
  html?: string;
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[a-záéíóúüñàâãçéêíóôõú']+/giu) ?? [];
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  const hay = haystack.toLowerCase();
  const n = needle.toLowerCase();
  let count = 0;
  let pos = 0;
  while ((pos = hay.indexOf(n, pos)) !== -1) {
    count += 1;
    pos += n.length;
  }
  return count;
}

export function analyzeKeywords(
  text: string,
  language: Language,
  options: AnalyzeKeywordsOptions = {}
): KeywordsResult {
  const limit = options.limit ?? 10;
  const tokens = tokenize(text);
  const totalWords = tokens.length;

  const freq = new Map<string, number>();
  for (const tok of tokens) {
    if (isStopword(tok, language)) continue;
    if (tok.length < 2) continue;
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }

  const sorted = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map<KeywordCount>(([word, count]) => ({
      word,
      count,
      density_percent: totalWords > 0 ? Math.round((count / totalWords) * 1000) / 10 : 0,
    }));

  const result: KeywordsResult = {
    language,
    total_words: totalWords,
    unique_words: freq.size,
    top_keywords: sorted,
  };

  if (options.focus_keyword) {
    const focus = options.focus_keyword;
    let presentInTitle = false;
    let presentInFirstParagraph = false;
    let presentInHeadings = false;
    let count = countOccurrences(text, focus);
    if (options.html) {
      const headings = extractHeadings(options.html);
      const paragraphs = extractParagraphs(options.html);
      // Also count occurrences in the html paragraph content so authoring views and
      // analyzers that pass content separately from html each contribute to the tally.
      count += countOccurrences(paragraphs.join(' '), focus);
      presentInHeadings = headings.some((h) => h.text.toLowerCase().includes(focus.toLowerCase()));
      // Convention: the first heading at level 1 is the "title" for analysis purposes.
      const title = headings.find((h) => h.level === 1);
      presentInTitle = Boolean(title && title.text.toLowerCase().includes(focus.toLowerCase()));
      presentInFirstParagraph = Boolean(
        paragraphs[0] && paragraphs[0].toLowerCase().includes(focus.toLowerCase())
      );
    }
    const density = totalWords > 0 ? Math.round((count / totalWords) * 1000) / 10 : 0;
    result.focus_keyword_stats = {
      keyword: focus,
      count,
      density_percent: density,
      present_in_title: presentInTitle,
      present_in_first_paragraph: presentInFirstParagraph,
      present_in_headings: presentInHeadings,
    };
  }

  return result;
}
