# mcp-wordpress — Plan 8: Analyzers + SEO Analysis Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build 4 pure analyzer modules and the 2 final tools: `wp_seo_analyze_post` and `wp_seo_suggest_internal_links`. After this plan, the toolset is complete (33/33) and the project is ready for `v1.0.0` via semantic-release.

**Architecture:** Four pure functions in `src/analyzers/` — no I/O, fully unit-testable with literal text inputs. Each operates on a string (post content, with HTML stripped where needed). Tools in `src/tools/seo/` orchestrate the analyzers by fetching the post via WPClient, then computing the analysis. Multi-language support: Spanish, English, Portuguese.

**Tech Stack:** Same as prior plans. No new dependencies (no `natural`, no `franc`, no `compromise` — all pure heuristics in <500 LOC per analyzer to keep the dependency tree small).

**Spec reference:** `docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md` section 9 (Analyzers).

**Out of scope:**
- Languages beyond ES/EN/PT (v1.5+)
- Advanced NLP (POS tagging, lemmatization) — only stopwords + frequency
- Image/media content analysis — text only
- Sentiment analysis

---

## File structure created/modified by this plan

```
mcp-wordpress/
├── src/analyzers/
│   ├── html.ts                          # NEW — stripHtml + textExtract helpers
│   ├── language.ts                      # NEW — language detection (heuristic)
│   ├── readability.ts                   # NEW — Flesch-Kincaid (ES/EN/PT)
│   ├── keywords.ts                      # NEW — TF + density + stopwords
│   ├── headings.ts                      # NEW — H1-H6 hierarchy lint
│   ├── internal-links.ts                # NEW — ranking-based suggester
│   └── stopwords.ts                     # NEW — stopword lists ES/EN/PT
├── src/tools/seo/
│   ├── analyze-post.ts                  # NEW
│   ├── suggest-internal-links.ts        # NEW
│   └── index.ts                         # MODIFIED — register 2 new tools
└── tests/unit/
    ├── analyzers/
    │   ├── html.test.ts                 # NEW
    │   ├── language.test.ts             # NEW
    │   ├── readability.test.ts          # NEW
    │   ├── keywords.test.ts             # NEW
    │   ├── headings.test.ts             # NEW
    │   └── internal-links.test.ts       # NEW
    └── tools/
        ├── seo-analyze-post.test.ts     # NEW
        └── seo-suggest-internal-links.test.ts # NEW
```

---

## Task 1: HTML strip + text extract helpers

**Files:**
- Create: `src/analyzers/html.ts`, `tests/unit/analyzers/html.test.ts`

- [ ] **Step 1.1: Write the failing test**

```ts
// tests/unit/analyzers/html.test.ts
import { describe, it, expect } from 'vitest';
import { stripHtml, extractParagraphs, extractHeadings } from '../../../src/analyzers/html.js';

describe('stripHtml', () => {
  it('removes tags and returns plain text', () => {
    expect(stripHtml('<p>Hello <strong>world</strong></p>')).toBe('Hello world');
  });

  it('preserves whitespace between block elements as a single space', () => {
    expect(stripHtml('<p>One</p><p>Two</p>')).toBe('One Two');
  });

  it('removes script and style content entirely', () => {
    expect(stripHtml('<p>Visible</p><script>alert(1)</script><style>p{color:red}</style>')).toBe('Visible');
  });

  it('decodes common HTML entities', () => {
    expect(stripHtml('&amp; &lt;tag&gt; &quot;quoted&quot; &nbsp; &#39;apos&#39;')).toBe(
      '& <tag> "quoted"   \'apos\''
    );
  });

  it('collapses whitespace runs', () => {
    expect(stripHtml('<p>a    b\n\nc</p>')).toBe('a b c');
  });
});

describe('extractParagraphs', () => {
  it('returns each paragraph as a separate string', () => {
    const html = '<p>First</p><p>Second</p><p>Third</p>';
    expect(extractParagraphs(html)).toEqual(['First', 'Second', 'Third']);
  });

  it('handles paragraphs with nested formatting', () => {
    expect(extractParagraphs('<p>Has <em>italic</em> and <strong>bold</strong></p>')).toEqual([
      'Has italic and bold',
    ]);
  });

  it('returns empty array for HTML with no <p> tags', () => {
    expect(extractParagraphs('<div>just a div</div>')).toEqual([]);
  });
});

describe('extractHeadings', () => {
  it('returns headings with levels and text in document order', () => {
    const html = '<h1>Title</h1><p>x</p><h2>Section A</h2><h3>Sub A1</h3><h2>Section B</h2>';
    expect(extractHeadings(html)).toEqual([
      { level: 1, text: 'Title' },
      { level: 2, text: 'Section A' },
      { level: 3, text: 'Sub A1' },
      { level: 2, text: 'Section B' },
    ]);
  });

  it('strips inline tags from heading text', () => {
    expect(extractHeadings('<h2>Read <strong>this</strong> now</h2>')).toEqual([
      { level: 2, text: 'Read this now' },
    ]);
  });

  it('returns empty array when no headings present', () => {
    expect(extractHeadings('<p>just text</p>')).toEqual([]);
  });
});
```

- [ ] **Step 1.2: Run, see fail**

```bash
npx vitest run tests/unit/analyzers/html.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 1.3: Implement `src/analyzers/html.ts`**

```ts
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
  // Decode entities.
  const decoded = decodeEntities(withoutTags);
  // Collapse whitespace.
  return decoded.replace(/\s+/g, ' ').trim();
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
```

- [ ] **Step 1.4: Run, see green**

Expected: 11 tests pass.

- [ ] **Step 1.5: Commit**

```bash
git add src/analyzers/html.ts tests/unit/analyzers/html.test.ts
git commit -m "feat(analyzers): stripHtml + extractParagraphs + extractHeadings utilities"
```

---

## Task 2: Stopwords + language detection

**Files:**
- Create: `src/analyzers/stopwords.ts`, `src/analyzers/language.ts`, `tests/unit/analyzers/language.test.ts`

- [ ] **Step 2.1: Implement `src/analyzers/stopwords.ts`**

```ts
// src/analyzers/stopwords.ts
// Top ~80 most common function words for each language.

export type Language = 'es' | 'en' | 'pt';

const ES = new Set([
  'a','al','algo','algunas','algunos','ante','antes','como','con','contra','cual','cuando',
  'de','del','desde','donde','durante','e','el','ella','ellas','ellos','en','entre','era',
  'erais','eran','eras','eres','es','esa','esas','ese','eso','esos','esta','estaba','estado',
  'estados','estamos','estan','estar','estas','este','esto','estos','estoy','fue','fuera',
  'ha','haber','habia','habian','han','has','hasta','hay','la','las','le','les','lo','los',
  'mas','me','mi','mis','mucho','muy','nada','ni','no','nos','nosotros','o','otra','otras',
  'otro','otros','para','pero','poco','por','porque','que','quien','se','sea','sin','sobre',
  'soy','su','sus','tambien','te','tiene','tienen','todo','todos','tu','tus','un','una',
  'unas','uno','unos','y','ya','yo',
]);

const EN = new Set([
  'a','about','above','after','again','against','all','am','an','and','any','are','as','at',
  'be','because','been','before','being','below','between','both','but','by','can','did','do',
  'does','doing','down','during','each','few','for','from','further','had','has','have','having',
  'he','her','here','hers','herself','him','himself','his','how','i','if','in','into','is','it',
  'its','itself','just','me','more','most','my','myself','no','nor','not','now','of','off','on',
  'once','only','or','other','our','ours','ourselves','out','over','own','same','she','should',
  'so','some','such','than','that','the','their','theirs','them','themselves','then','there',
  'these','they','this','those','through','to','too','under','until','up','very','was','we',
  'were','what','when','where','which','while','who','whom','why','will','with','you','your',
  'yours','yourself','yourselves',
]);

const PT = new Set([
  'a','ao','aos','aquela','aquelas','aquele','aqueles','aquilo','as','até','com','como','da',
  'das','de','dela','delas','dele','deles','depois','do','dos','e','é','ela','elas','ele',
  'eles','em','entre','era','eram','éramos','essa','essas','esse','esses','esta','estas',
  'este','estes','eu','foi','fomos','for','foram','fôramos','formos','fôssemos','há','isso',
  'isto','já','lhe','lhes','mais','mas','me','mesmo','meu','meus','minha','minhas','muito',
  'na','não','nas','nem','no','nos','nós','nossa','nossas','nosso','nossos','num','numa','o',
  'os','ou','para','pela','pelas','pelo','pelos','por','porque','qual','quando','que','quem',
  'são','se','seja','sem','será','seu','seus','só','sua','suas','também','te','tem','tém',
  'temos','tenho','teu','teus','tu','tua','tuas','um','uma','você','vocês',
]);

export const STOPWORDS: Record<Language, Set<string>> = { es: ES, en: EN, pt: PT };

export function isStopword(word: string, language: Language): boolean {
  return STOPWORDS[language].has(word.toLowerCase());
}
```

- [ ] **Step 2.2: Write the failing test for language detection**

```ts
// tests/unit/analyzers/language.test.ts
import { describe, it, expect } from 'vitest';
import { detectLanguage } from '../../../src/analyzers/language.js';

describe('detectLanguage', () => {
  it('detects Spanish from stopword overlap', () => {
    const text = 'El gato come pescado en la cocina y bebe agua de la fuente todos los dias';
    expect(detectLanguage(text)).toBe('es');
  });

  it('detects English from stopword overlap', () => {
    const text = 'The cat eats fish in the kitchen and drinks water from the fountain every day';
    expect(detectLanguage(text)).toBe('en');
  });

  it('detects Portuguese from stopword overlap', () => {
    const text = 'O gato come peixe na cozinha e bebe água da fonte todos os dias da semana';
    expect(detectLanguage(text)).toBe('pt');
  });

  it('defaults to en when input is too short', () => {
    expect(detectLanguage('hi')).toBe('en');
  });

  it('respects explicit hint', () => {
    const text = 'The cat eats fish';
    expect(detectLanguage(text, 'pt')).toBe('pt');
  });
});
```

- [ ] **Step 2.3: Run, see fail**

- [ ] **Step 2.4: Implement `src/analyzers/language.ts`**

```ts
import { STOPWORDS, type Language } from './stopwords.js';

const LANG_ORDER: Language[] = ['es', 'en', 'pt'];

export function detectLanguage(text: string, hint?: Language): Language {
  if (hint) return hint;
  const tokens = text.toLowerCase().match(/[a-záéíóúüñàâãçéêíóôõú]+/giu) ?? [];
  if (tokens.length < 5) return 'en';
  const scores: Record<Language, number> = { es: 0, en: 0, pt: 0 };
  for (const tok of tokens) {
    for (const lang of LANG_ORDER) {
      if (STOPWORDS[lang].has(tok)) scores[lang] += 1;
    }
  }
  // Highest score wins, tiebreak in LANG_ORDER (es first by convention).
  let best: Language = 'en';
  let bestScore = -1;
  for (const lang of LANG_ORDER) {
    if (scores[lang] > bestScore) {
      best = lang;
      bestScore = scores[lang];
    }
  }
  return best;
}
```

- [ ] **Step 2.5: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 2.6: Commit**

```bash
git add src/analyzers/stopwords.ts src/analyzers/language.ts tests/unit/analyzers/language.test.ts
git commit -m "feat(analyzers): stopword sets and stopword-based language detection (es/en/pt)"
```

---

## Task 3: Readability analyzer

**Files:**
- Create: `src/analyzers/readability.ts`, `tests/unit/analyzers/readability.test.ts`

- [ ] **Step 3.1: Write the failing test**

```ts
// tests/unit/analyzers/readability.test.ts
import { describe, it, expect } from 'vitest';
import { analyzeReadability, fresLevel } from '../../../src/analyzers/readability.js';

describe('analyzeReadability', () => {
  it('counts words and sentences in English', () => {
    const text = 'The cat sat on the mat. It was a sunny day.';
    const r = analyzeReadability(text, 'en');
    expect(r.word_count).toBe(11);
    expect(r.sentence_count).toBe(2);
    expect(r.language).toBe('en');
  });

  it('counts words and sentences in Spanish', () => {
    const text = 'El gato come pescado. Bebe agua todos los dias.';
    const r = analyzeReadability(text, 'es');
    expect(r.word_count).toBe(9);
    expect(r.sentence_count).toBe(2);
    expect(r.language).toBe('es');
  });

  it('computes a higher FRES for simple text than complex text', () => {
    const simple = 'I like cats. Cats are nice. I have a cat.';
    const complex = 'Notwithstanding the considerations articulated heretofore regarding the implementation of multifaceted architectural paradigms, the operational consequences remain unequivocally indeterminate.';
    const rSimple = analyzeReadability(simple, 'en');
    const rComplex = analyzeReadability(complex, 'en');
    expect(rSimple.score).toBeGreaterThan(rComplex.score);
  });

  it('returns zero counts and score=0 for empty text', () => {
    const r = analyzeReadability('', 'en');
    expect(r.word_count).toBe(0);
    expect(r.sentence_count).toBe(0);
    expect(r.score).toBe(0);
  });

  it('classifies a score >= 90 as very_easy', () => {
    expect(fresLevel(95)).toBe('very_easy');
  });

  it('classifies a score 70-79 as fairly_easy', () => {
    expect(fresLevel(75)).toBe('fairly_easy');
  });

  it('classifies a score 0-29 as very_difficult', () => {
    expect(fresLevel(10)).toBe('very_difficult');
  });

  it('handles missing language by detecting it', () => {
    const text = 'The quick brown fox jumps over the lazy dog every single morning of the week';
    const r = analyzeReadability(text);
    expect(r.language).toBe('en');
  });
});
```

- [ ] **Step 3.2: Run, see fail**

- [ ] **Step 3.3: Implement `src/analyzers/readability.ts`**

```ts
import { detectLanguage } from './language.js';
import type { Language } from './stopwords.js';

export type FRESLevel =
  | 'very_easy'
  | 'easy'
  | 'fairly_easy'
  | 'standard'
  | 'fairly_difficult'
  | 'difficult'
  | 'very_difficult';

export interface ReadabilityResult {
  language: Language;
  word_count: number;
  sentence_count: number;
  syllable_count: number;
  score: number;
  grade: number;
  level: FRESLevel;
}

export function fresLevel(score: number): FRESLevel {
  if (score >= 90) return 'very_easy';
  if (score >= 80) return 'easy';
  if (score >= 70) return 'fairly_easy';
  if (score >= 60) return 'standard';
  if (score >= 50) return 'fairly_difficult';
  if (score >= 30) return 'difficult';
  return 'very_difficult';
}

function countSentences(text: string): number {
  const matches = text.match(/[.!?]+(?=\s|$)/g);
  return matches ? matches.length : 0;
}

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[a-záéíóúüñàâãçéêíóôõú']+/giu) ?? [];
}

const VOWELS_EN = /[aeiouy]/i;

function countSyllablesEN(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length === 0) return 0;
  if (w.length <= 3) return 1;
  // Group consecutive vowels as one syllable.
  const groups = w.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 0;
  // Silent trailing 'e' adjustment.
  if (w.endsWith('e') && !w.endsWith('le') && count > 1) count -= 1;
  return Math.max(1, count);
}

function countSyllablesESPT(word: string): number {
  // Spanish/Portuguese: count vowel groups (excluding 'u' after 'q'/'g' before 'e'/'i').
  const w = word.toLowerCase().replace(/qu([eiéí])/g, 'q$1').replace(/gu([eiéí])/g, 'g$1');
  const groups = w.match(/[aeiouáéíóúü]+/gi);
  return Math.max(1, groups ? groups.length : 1);
}

function countSyllables(word: string, language: Language): number {
  return language === 'en' ? countSyllablesEN(word) : countSyllablesESPT(word);
}

export function analyzeReadability(text: string, language?: Language): ReadabilityResult {
  const lang = detectLanguage(text, language);
  const words = tokenizeWords(text);
  const sentences = countSentences(text);
  let syllables = 0;
  for (const w of words) {
    syllables += countSyllables(w, lang);
  }
  if (words.length === 0 || sentences === 0) {
    return {
      language: lang,
      word_count: words.length,
      sentence_count: sentences,
      syllable_count: syllables,
      score: 0,
      grade: 0,
      level: 'very_difficult',
    };
  }
  // Standard Flesch Reading Ease (English-tuned but used cross-lingually as a heuristic).
  const wordsPerSentence = words.length / sentences;
  const syllablesPerWord = syllables / words.length;
  const score = 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord;
  const grade = 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59;
  return {
    language: lang,
    word_count: words.length,
    sentence_count: sentences,
    syllable_count: syllables,
    score: Math.round(score * 10) / 10,
    grade: Math.round(grade * 10) / 10,
    level: fresLevel(score),
  };
}
```

- [ ] **Step 3.4: Run, see green**

Expected: 8 tests pass.

- [ ] **Step 3.5: Commit**

```bash
git add src/analyzers/readability.ts tests/unit/analyzers/readability.test.ts
git commit -m "feat(analyzers): Flesch-Kincaid readability with multi-language syllable counting"
```

---

## Task 4: Keywords analyzer

**Files:**
- Create: `src/analyzers/keywords.ts`, `tests/unit/analyzers/keywords.test.ts`

- [ ] **Step 4.1: Write the failing test**

```ts
// tests/unit/analyzers/keywords.test.ts
import { describe, it, expect } from 'vitest';
import { analyzeKeywords } from '../../../src/analyzers/keywords.js';

describe('analyzeKeywords', () => {
  it('returns total words and unique words', () => {
    const text = 'cat dog cat fish cat dog';
    const r = analyzeKeywords(text, 'en');
    expect(r.total_words).toBe(6);
    expect(r.unique_words).toBe(3);
  });

  it('filters out stopwords from the keyword list', () => {
    const text = 'The cat is the best the cat ever';
    const r = analyzeKeywords(text, 'en');
    const words = r.top_keywords.map((k) => k.word);
    expect(words).not.toContain('the');
    expect(words).not.toContain('is');
    expect(words).toContain('cat');
  });

  it('ranks keywords by frequency descending', () => {
    const text = 'apple banana apple cherry apple banana';
    const r = analyzeKeywords(text, 'en');
    expect(r.top_keywords[0]?.word).toBe('apple');
    expect(r.top_keywords[0]?.count).toBe(3);
    expect(r.top_keywords[1]?.word).toBe('banana');
    expect(r.top_keywords[1]?.count).toBe(2);
  });

  it('computes density as percentage of total words', () => {
    const text = 'cat cat cat dog';
    const r = analyzeKeywords(text, 'en');
    const cat = r.top_keywords.find((k) => k.word === 'cat');
    expect(cat?.density_percent).toBe(75);
  });

  it('limits top_keywords to limit param (default 10)', () => {
    const words = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
    // Duplicate to defeat stopword filtering and ensure they count.
    const text = words.flatMap((w) => [w, w, w]).join(' ');
    const r = analyzeKeywords(text, 'en', { limit: 5 });
    expect(r.top_keywords).toHaveLength(5);
  });

  it('returns focus_keyword_stats when focus is provided', () => {
    const text = 'best cat food brand cat food review cat food guide';
    const html = '<h1>Best Cat Food</h1><p>Cat food is great. We love cat food.</p><h2>Why this matters</h2><p>Many reasons.</p>';
    const r = analyzeKeywords(text, 'en', { focus_keyword: 'cat food', html });
    expect(r.focus_keyword_stats).toBeDefined();
    expect(r.focus_keyword_stats?.count).toBe(5);
    expect(r.focus_keyword_stats?.present_in_title).toBe(true);
    expect(r.focus_keyword_stats?.present_in_first_paragraph).toBe(true);
    expect(r.focus_keyword_stats?.present_in_headings).toBe(true);
  });

  it('handles empty text gracefully', () => {
    const r = analyzeKeywords('', 'en');
    expect(r.total_words).toBe(0);
    expect(r.unique_words).toBe(0);
    expect(r.top_keywords).toEqual([]);
  });
});
```

- [ ] **Step 4.2: Run, see fail**

- [ ] **Step 4.3: Implement `src/analyzers/keywords.ts`**

```ts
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

interface AnalyzeKeywordsOptions {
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
    const count = countOccurrences(text, focus);
    const density = totalWords > 0 ? Math.round((count / totalWords) * 1000) / 10 : 0;
    let presentInTitle = false;
    let presentInFirstParagraph = false;
    let presentInHeadings = false;
    if (options.html) {
      const headings = extractHeadings(options.html);
      const paragraphs = extractParagraphs(options.html);
      presentInHeadings = headings.some((h) => h.text.toLowerCase().includes(focus.toLowerCase()));
      // Convention: the first heading at level 1 is the "title" for analysis purposes.
      const title = headings.find((h) => h.level === 1);
      presentInTitle = Boolean(title && title.text.toLowerCase().includes(focus.toLowerCase()));
      presentInFirstParagraph = Boolean(
        paragraphs[0] && paragraphs[0].toLowerCase().includes(focus.toLowerCase())
      );
    }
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
```

- [ ] **Step 4.4: Run, see green**

Expected: 7 tests pass.

- [ ] **Step 4.5: Commit**

```bash
git add src/analyzers/keywords.ts tests/unit/analyzers/keywords.test.ts
git commit -m "feat(analyzers): keyword density + focus keyword presence in title/paragraph/headings"
```

---

## Task 5: Headings analyzer

**Files:**
- Create: `src/analyzers/headings.ts`, `tests/unit/analyzers/headings.test.ts`

- [ ] **Step 5.1: Write the failing test**

```ts
// tests/unit/analyzers/headings.test.ts
import { describe, it, expect } from 'vitest';
import { analyzeHeadings } from '../../../src/analyzers/headings.js';

describe('analyzeHeadings', () => {
  it('returns headings list and counts', () => {
    const html = '<h1>Title</h1><h2>A</h2><h2>B</h2><h3>B1</h3>';
    const r = analyzeHeadings(html);
    expect(r.total_headings).toBe(4);
    expect(r.h1_count).toBe(1);
    expect(r.issues).toEqual([]);
  });

  it('flags missing H1', () => {
    const html = '<h2>Section</h2><p>content</p>';
    const r = analyzeHeadings(html);
    expect(r.issues.some((i) => i.type === 'missing_h1')).toBe(true);
  });

  it('flags multiple H1', () => {
    const html = '<h1>One</h1><h1>Two</h1>';
    const r = analyzeHeadings(html);
    expect(r.issues.some((i) => i.type === 'multiple_h1')).toBe(true);
  });

  it('flags level skipping (h1 -> h3 without h2)', () => {
    const html = '<h1>Title</h1><h3>Skip</h3>';
    const r = analyzeHeadings(html);
    expect(r.issues.some((i) => i.type === 'level_skip')).toBe(true);
  });

  it('does NOT flag a h2 then h2 (same level, fine)', () => {
    const html = '<h1>Title</h1><h2>A</h2><h2>B</h2>';
    const r = analyzeHeadings(html);
    expect(r.issues.filter((i) => i.type === 'level_skip')).toEqual([]);
  });

  it('does NOT flag descent from h3 back to h2 (returning is fine)', () => {
    const html = '<h1>Title</h1><h2>A</h2><h3>A1</h3><h2>B</h2>';
    const r = analyzeHeadings(html);
    expect(r.issues.filter((i) => i.type === 'level_skip')).toEqual([]);
  });

  it('flags when first heading is not h1', () => {
    const html = '<h2>First</h2><h1>Then h1</h1>';
    const r = analyzeHeadings(html);
    expect(r.issues.some((i) => i.type === 'first_not_h1')).toBe(true);
  });

  it('handles HTML with no headings', () => {
    const r = analyzeHeadings('<p>just text</p>');
    expect(r.total_headings).toBe(0);
    expect(r.h1_count).toBe(0);
    expect(r.issues.some((i) => i.type === 'no_headings')).toBe(true);
  });
});
```

- [ ] **Step 5.2: Run, see fail**

- [ ] **Step 5.3: Implement `src/analyzers/headings.ts`**

```ts
import { extractHeadings, type ExtractedHeading } from './html.js';

export type HeadingIssueType =
  | 'no_headings'
  | 'missing_h1'
  | 'multiple_h1'
  | 'level_skip'
  | 'first_not_h1'
  | 'empty_heading';

export interface HeadingIssue {
  type: HeadingIssueType;
  message: string;
  heading_index?: number;
}

export interface HeadingsResult {
  headings: ExtractedHeading[];
  total_headings: number;
  h1_count: number;
  issues: HeadingIssue[];
}

export function analyzeHeadings(html: string): HeadingsResult {
  const headings = extractHeadings(html);
  const issues: HeadingIssue[] = [];
  const h1Count = headings.filter((h) => h.level === 1).length;

  if (headings.length === 0) {
    issues.push({ type: 'no_headings', message: 'The content has no headings at all (no <h1>-<h6>).' });
    return { headings, total_headings: 0, h1_count: 0, issues };
  }

  if (h1Count === 0) {
    issues.push({ type: 'missing_h1', message: 'No <h1> heading found. Every page should have exactly one <h1>.' });
  }
  if (h1Count > 1) {
    issues.push({
      type: 'multiple_h1',
      message: `Found ${h1Count} <h1> headings. Pages should have exactly one.`,
    });
  }
  if (headings[0] && headings[0].level !== 1) {
    issues.push({
      type: 'first_not_h1',
      message: `First heading is <h${headings[0].level}>; it should be <h1>.`,
      heading_index: 0,
    });
  }

  // Level-skip check: a skip is going from level N to level N+2 or more (going up, not down).
  for (let i = 1; i < headings.length; i += 1) {
    const prev = headings[i - 1]?.level ?? 0;
    const curr = headings[i]?.level ?? 0;
    if (curr > prev + 1) {
      issues.push({
        type: 'level_skip',
        message: `Heading at index ${i} jumps from <h${prev}> to <h${curr}> (skipping level${
          curr - prev - 1 > 1 ? 's' : ''
        }).`,
        heading_index: i,
      });
    }
  }

  return { headings, total_headings: headings.length, h1_count: h1Count, issues };
}
```

- [ ] **Step 5.4: Run, see green**

Expected: 8 tests pass.

- [ ] **Step 5.5: Commit**

```bash
git add src/analyzers/headings.ts tests/unit/analyzers/headings.test.ts
git commit -m "feat(analyzers): headings hierarchy lint (h1 count, level skips, first-not-h1)"
```

---

## Task 6: Internal links suggester

**Files:**
- Create: `src/analyzers/internal-links.ts`, `tests/unit/analyzers/internal-links.test.ts`

- [ ] **Step 6.1: Write the failing test**

```ts
// tests/unit/analyzers/internal-links.test.ts
import { describe, it, expect } from 'vitest';
import { rankInternalLinkCandidates } from '../../../src/analyzers/internal-links.js';

const candidates = [
  {
    id: 1,
    title: 'Best Cat Food Brands of 2026',
    excerpt: 'A roundup of the top cat food brands.',
    link: 'https://example.com/best-cat-food',
    date: '2026-05-01T00:00:00',
  },
  {
    id: 2,
    title: 'Dog Training Basics',
    excerpt: 'Learn how to train your dog.',
    link: 'https://example.com/dog-training',
    date: '2024-01-01T00:00:00',
  },
  {
    id: 3,
    title: 'Why Cats Sleep So Much',
    excerpt: 'Cats sleep a lot. Here is why.',
    link: 'https://example.com/cats-sleep',
    date: '2026-04-01T00:00:00',
  },
  {
    id: 4,
    title: 'Just an unrelated article',
    excerpt: 'About something else entirely.',
    link: 'https://example.com/unrelated',
    date: '2026-03-01T00:00:00',
  },
];

describe('rankInternalLinkCandidates', () => {
  it('ranks title matches higher than excerpt-only matches', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat');
    expect(ranked[0]?.post_id).toBe(1);
    // Both #1 and #3 match in title; ranking should put both above #2 and #4.
    const titleMatches = ranked.filter((r) => r.post_id === 1 || r.post_id === 3);
    expect(titleMatches.length).toBe(2);
  });

  it('excludes the source post from results', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat', { excludePostId: 1 });
    expect(ranked.find((r) => r.post_id === 1)).toBeUndefined();
  });

  it('returns suggested anchor text matching the keyword', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat');
    expect(ranked[0]?.suggested_anchor.toLowerCase()).toContain('cat');
  });

  it('respects the limit option', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat', { limit: 2 });
    expect(ranked.length).toBeLessThanOrEqual(2);
  });

  it('returns empty array when no candidates match', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'spaceship');
    expect(ranked).toEqual([]);
  });

  it('boosts more recent posts in tie-breaking', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat');
    // Both #1 (2026-05) and #3 (2026-04) match the title. The more recent one (#1) should come first.
    expect(ranked[0]?.post_id).toBe(1);
  });

  it('includes a reason explaining why each post was suggested', () => {
    const ranked = rankInternalLinkCandidates(candidates, 'cat');
    expect(ranked[0]?.reason).toBeTruthy();
  });
});
```

- [ ] **Step 6.2: Run, see fail**

- [ ] **Step 6.3: Implement `src/analyzers/internal-links.ts`**

```ts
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
    if (titleMatches > 0) reasonParts.push(`${titleMatches} title match${titleMatches > 1 ? 'es' : ''}`);
    if (excerptMatches > 0) reasonParts.push(`${excerptMatches} excerpt match${excerptMatches > 1 ? 'es' : ''}`);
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
```

- [ ] **Step 6.4: Run, see green**

Expected: 7 tests pass.

- [ ] **Step 6.5: Commit**

```bash
git add src/analyzers/internal-links.ts tests/unit/analyzers/internal-links.test.ts
git commit -m "feat(analyzers): internal-links ranker (title weight, excerpt weight, recency boost)"
```

---

## Task 7: `wp_seo_analyze_post` tool

**Files:**
- Create: `src/tools/seo/analyze-post.ts`, `tests/unit/tools/seo-analyze-post.test.ts`

- [ ] **Step 7.1: Write the failing test**

```ts
// tests/unit/tools/seo-analyze-post.test.ts
import { describe, it, expect, vi } from 'vitest';
import { seoAnalyzePostTool } from '../../../src/tools/seo/analyze-post.js';
import type { WPClient } from '../../../src/wp-client.js';

const samplePost = {
  id: 100,
  title: { rendered: 'Best Cat Food Brands' },
  content: {
    rendered:
      '<h1>Best Cat Food Brands</h1><p>Choosing the right cat food is important. Many brands offer good cat food.</p><h2>Top picks</h2><p>Our top picks are amazing.</p>',
    raw: '<h1>Best Cat Food Brands</h1><p>Choosing the right cat food is important. Many brands offer good cat food.</p><h2>Top picks</h2><p>Our top picks are amazing.</p>',
    protected: false,
  },
  excerpt: { rendered: 'A guide to cat food.' },
  status: 'publish',
  link: 'https://example.com/cat-food',
  slug: 'cat-food',
};

function mockClient(post: unknown = samplePost): WPClient {
  return {
    request: vi.fn().mockResolvedValue(post),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_analyze_post', () => {
  it('returns readability + keywords + headings analyses', async () => {
    const client = mockClient();
    const result = await seoAnalyzePostTool(client).handler({ post_id: 100 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        post_id: number;
        readability: { score: number; word_count: number };
        keywords: { top_keywords: Array<{ word: string }>; total_words: number };
        headings: { h1_count: number; total_headings: number };
        length: { word_count: number; paragraph_count: number; heading_count: number };
      };
      expect(data.post_id).toBe(100);
      expect(data.readability.word_count).toBeGreaterThan(0);
      expect(data.keywords.top_keywords.length).toBeGreaterThan(0);
      expect(data.headings.h1_count).toBe(1);
      expect(data.headings.total_headings).toBe(2);
      expect(data.length.paragraph_count).toBe(2);
      expect(data.length.heading_count).toBe(2);
    }
  });

  it('includes focus_keyword_stats when focus_keyword is provided', async () => {
    const client = mockClient();
    const result = await seoAnalyzePostTool(client).handler({
      post_id: 100,
      focus_keyword: 'cat food',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        keywords: { focus_keyword_stats?: { count: number; present_in_title: boolean } };
      };
      expect(data.keywords.focus_keyword_stats?.count).toBeGreaterThan(0);
      expect(data.keywords.focus_keyword_stats?.present_in_title).toBe(true);
    }
  });

  it('respects language override', async () => {
    const client = mockClient();
    const result = await seoAnalyzePostTool(client).handler({ post_id: 100, language: 'es' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { readability: { language: string } };
      expect(data.readability.language).toBe('es');
    }
  });

  it('requires read tier', async () => {
    const client = mockClient();
    await seoAnalyzePostTool(client).handler({ post_id: 100 });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });

  it('rejects non-integer post_id', async () => {
    const client = mockClient();
    const result = await seoAnalyzePostTool(client).handler({ post_id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
```

- [ ] **Step 7.2: Run, see fail**

- [ ] **Step 7.3: Implement `src/tools/seo/analyze-post.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { analyzeReadability } from '../../analyzers/readability.js';
import { analyzeKeywords } from '../../analyzers/keywords.js';
import { analyzeHeadings } from '../../analyzers/headings.js';
import { stripHtml, extractParagraphs, extractHeadings } from '../../analyzers/html.js';
import type { Language } from '../../analyzers/stopwords.js';

const inputSchema = z
  .object({
    post_id: z.number().int().positive(),
    language: z.enum(['es', 'en', 'pt']).optional(),
    focus_keyword: z.string().min(1).max(100).optional(),
  })
  .strict();

interface WPPostForAnalysis {
  id: number;
  title?: { rendered: string };
  content?: { rendered: string; raw?: string; protected: boolean };
  excerpt?: { rendered: string };
  link?: string;
}

export function seoAnalyzePostTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_analyze_post',
    description:
      'Run SEO/content analysis on a post: readability (Flesch-Kincaid in ES/EN/PT), keyword density, headings hierarchy lint, content length stats. Optionally pass focus_keyword to get presence stats (in title, first paragraph, headings) and density of that exact term.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');
      const post = await client.request<WPPostForAnalysis>(`/wp/v2/posts/${input.post_id}`, {
        query: { context: 'edit' },
      });
      const html = post.content?.raw ?? post.content?.rendered ?? '';
      const text = stripHtml(html);
      const language: Language = input.language ?? 'en';
      const headings = extractHeadings(html);
      const paragraphs = extractParagraphs(html);

      const readability = analyzeReadability(text, input.language);
      const keywordsOpts = input.focus_keyword
        ? { focus_keyword: input.focus_keyword, html }
        : {};
      const keywords = analyzeKeywords(text, readability.language, keywordsOpts);
      const headingsResult = analyzeHeadings(html);

      return {
        post_id: post.id,
        title: post.title?.rendered ?? '',
        link: post.link ?? '',
        language: input.language ? language : readability.language,
        readability,
        keywords,
        headings: headingsResult,
        length: {
          word_count: readability.word_count,
          character_count: text.length,
          paragraph_count: paragraphs.length,
          heading_count: headings.length,
          average_words_per_paragraph:
            paragraphs.length > 0
              ? Math.round((readability.word_count / paragraphs.length) * 10) / 10
              : 0,
        },
      };
    },
  });
}
```

- [ ] **Step 7.4: Run, see green**

Expected: 5 tests pass.

- [ ] **Step 7.5: Commit**

```bash
git add src/tools/seo/analyze-post.ts tests/unit/tools/seo-analyze-post.test.ts
git commit -m "feat(tools/seo): wp_seo_analyze_post combines readability + keywords + headings"
```

---

## Task 8: `wp_seo_suggest_internal_links` tool

**Files:**
- Create: `src/tools/seo/suggest-internal-links.ts`, `tests/unit/tools/seo-suggest-internal-links.test.ts`

- [ ] **Step 8.1: Write the failing test**

```ts
// tests/unit/tools/seo-suggest-internal-links.test.ts
import { describe, it, expect, vi } from 'vitest';
import { seoSuggestInternalLinksTool } from '../../../src/tools/seo/suggest-internal-links.js';
import type { WPClient } from '../../../src/wp-client.js';

const candidatesFromWP = [
  {
    id: 1,
    title: { rendered: 'Best Cat Food Brands' },
    excerpt: { rendered: 'A roundup of the top cat food brands.' },
    link: 'https://example.com/best-cat-food',
    date: '2026-05-01T00:00:00',
  },
  {
    id: 2,
    title: { rendered: 'Dog Training Basics' },
    excerpt: { rendered: 'Learn how to train your dog.' },
    link: 'https://example.com/dog-training',
    date: '2024-01-01T00:00:00',
  },
];

function mockClient(searchResult: unknown = candidatesFromWP, postForKeyword?: unknown): WPClient {
  return {
    request: vi.fn(async (path: string) => {
      if (path.startsWith('/wp/v2/posts/') && !path.includes('?')) {
        return postForKeyword;
      }
      return searchResult;
    }),
    logger: { error: vi.fn() },
    modeGuard: { require: vi.fn() },
  } as unknown as WPClient;
}

describe('wp_seo_suggest_internal_links', () => {
  it('returns ranked suggestions when keyword is provided', async () => {
    const client = mockClient();
    const result = await seoSuggestInternalLinksTool(client).handler({ keyword: 'cat' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as {
        keyword: string;
        suggestions: Array<{ post_id: number; suggested_anchor: string }>;
      };
      expect(data.keyword).toBe('cat');
      expect(data.suggestions[0]?.post_id).toBe(1);
    }
  });

  it('rejects when neither keyword nor post_id is provided', async () => {
    const client = mockClient();
    const result = await seoSuggestInternalLinksTool(client).handler({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });

  it('uses post_id to derive a keyword from the post title', async () => {
    const post = {
      id: 5,
      title: { rendered: 'Why Cats Love Pesto' },
      content: { rendered: '<p>Cats love pesto and tomatoes.</p>', raw: '<p>Cats love pesto and tomatoes.</p>', protected: false },
      excerpt: { rendered: 'A surprising fact.' },
      link: 'https://example.com/cats-pesto',
    };
    const client = mockClient(candidatesFromWP, post);
    const result = await seoSuggestInternalLinksTool(client).handler({ post_id: 5 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { source_post_id: number | null; keyword: string };
      expect(data.source_post_id).toBe(5);
      expect(data.keyword.length).toBeGreaterThan(0);
    }
  });

  it('excludes the source post from suggestions', async () => {
    const post = {
      id: 1,
      title: { rendered: 'Best Cat Food Brands' },
      content: { rendered: '<p>Cat content.</p>', raw: '<p>Cat content.</p>', protected: false },
      excerpt: { rendered: 'About cats.' },
      link: 'https://example.com/best-cat-food',
    };
    const client = mockClient(candidatesFromWP, post);
    const result = await seoSuggestInternalLinksTool(client).handler({ post_id: 1, keyword: 'cat' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { suggestions: Array<{ post_id: number }> };
      expect(data.suggestions.find((s) => s.post_id === 1)).toBeUndefined();
    }
  });

  it('requires read tier', async () => {
    const client = mockClient();
    await seoSuggestInternalLinksTool(client).handler({ keyword: 'cat' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } }).modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });

  it('respects limit option', async () => {
    const client = mockClient();
    const result = await seoSuggestInternalLinksTool(client).handler({ keyword: 'cat', limit: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { suggestions: unknown[] };
      expect(data.suggestions.length).toBeLessThanOrEqual(1);
    }
  });
});
```

- [ ] **Step 8.2: Run, see fail**

- [ ] **Step 8.3: Implement `src/tools/seo/suggest-internal-links.ts`**

```ts
import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { rankInternalLinkCandidates, type LinkCandidate } from '../../analyzers/internal-links.js';
import { analyzeKeywords } from '../../analyzers/keywords.js';
import { stripHtml } from '../../analyzers/html.js';
import { detectLanguage } from '../../analyzers/language.js';

const inputSchema = z
  .object({
    keyword: z.string().min(1).max(100).optional(),
    post_id: z.number().int().positive().optional(),
    limit: z.number().int().min(1).max(50).default(10),
    status: z.enum(['publish', 'draft', 'pending', 'private', 'any']).default('publish'),
  })
  .strict()
  .refine((v) => v.keyword !== undefined || v.post_id !== undefined, {
    message: 'Provide either keyword or post_id (at least one)',
  });

interface WPPostShort {
  id: number;
  title: { rendered: string };
  excerpt: { rendered: string };
  link: string;
  date: string;
  content?: { rendered: string; raw?: string };
}

export function seoSuggestInternalLinksTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_seo_suggest_internal_links',
    description:
      'Suggest internal links: given a keyword or a post_id, returns a ranked list of related published posts to link to. Ranking weights: title matches (3x) > excerpt matches (1x) + recency boost. The source post is excluded when post_id is provided.',
    toolset: 'seo',
    schema: inputSchema,
    run: async (input, { client }) => {
      client.modeGuard.require('read');

      // Derive the keyword if only post_id is given.
      let keyword = input.keyword;
      let sourcePost: WPPostShort | null = null;
      if (input.post_id !== undefined) {
        sourcePost = await client.request<WPPostShort>(`/wp/v2/posts/${input.post_id}`, {
          query: { context: 'edit' },
        });
        if (!keyword) {
          // Take the top non-stopword from the source post's title + content.
          const text = stripHtml(sourcePost.content?.raw ?? sourcePost.content?.rendered ?? '');
          const language = detectLanguage(`${sourcePost.title?.rendered ?? ''} ${text}`);
          const analysis = analyzeKeywords(`${sourcePost.title?.rendered ?? ''} ${text}`, language, { limit: 1 });
          keyword = analysis.top_keywords[0]?.word;
          if (!keyword || keyword.length === 0) {
            // Fall back to the first significant word from the title.
            keyword = (sourcePost.title?.rendered ?? '').split(/\s+/)[0] ?? '';
          }
        }
      }

      if (!keyword) {
        return {
          source_post_id: input.post_id ?? null,
          keyword: '',
          suggestions: [],
        };
      }

      // Query candidate posts via REST search.
      const found = await client.request<WPPostShort[]>('/wp/v2/posts', {
        query: {
          status: input.status,
          per_page: Math.min(input.limit * 5, 100),
          search: keyword,
          orderby: 'relevance',
        },
      });

      const candidates: LinkCandidate[] = (Array.isArray(found) ? found : []).map((p) => ({
        id: p.id,
        title: p.title?.rendered ?? '',
        excerpt: p.excerpt?.rendered ?? '',
        link: p.link,
        date: p.date,
      }));

      const ranked = rankInternalLinkCandidates(candidates, keyword, {
        limit: input.limit,
        ...(input.post_id !== undefined ? { excludePostId: input.post_id } : {}),
      });

      return {
        source_post_id: input.post_id ?? null,
        keyword,
        candidates_evaluated: candidates.length,
        suggestions: ranked,
      };
    },
  });
}
```

- [ ] **Step 8.4: Run, see green**

Expected: 6 tests pass.

- [ ] **Step 8.5: Commit**

```bash
git add src/tools/seo/suggest-internal-links.ts tests/unit/tools/seo-suggest-internal-links.test.ts
git commit -m "feat(tools/seo): wp_seo_suggest_internal_links with keyword or post_id input"
```

---

## Task 9: Register new SEO tools + README + tag v1.0.0-rc1

**Files:**
- Modify: `src/tools/seo/index.ts`
- Modify: `README.md`

- [ ] **Step 9.1: Update `src/tools/seo/index.ts`**

```ts
import type { WPClient } from '../../wp-client.js';
import type { ToolDefinition } from '../tool.js';
import { seoDetectProviderTool } from './detect-provider.js';
import { seoGetMetaTool } from './get-meta.js';
import { seoSetMetaTool } from './set-meta.js';
import { seoAnalyzePostTool } from './analyze-post.js';
import { seoSuggestInternalLinksTool } from './suggest-internal-links.js';

export function getSeoTools(client: WPClient): ToolDefinition[] {
  return [
    seoDetectProviderTool(client),
    seoGetMetaTool(client),
    seoSetMetaTool(client),
    seoAnalyzePostTool(client),
    seoSuggestInternalLinksTool(client),
  ];
}
```

- [ ] **Step 9.2: Full QA gate**

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run format:check
```

All clean. Expected: **207 + 11 + 5 + 8 + 7 + 8 + 7 + 5 + 6 = 264 tests**.

- [ ] **Step 9.3: Smoke test** (Node 22)

```bash
WP_URL=https://example.com WP_USER=admin WP_APP_PASSWORD='aaaa bbbb cccc dddd eeee ffff' \
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | node dist/index.js 2>/dev/null | \
  python3 -c "import sys,json; d=json.load(sys.stdin); names=sorted([t['name'] for t in d['result']['tools']]); print('count:', len(names))"
```

Expected: count is `33` (31 + 2).

- [ ] **Step 9.4: Update README**

Change `## v0.9 — what works today` to `## v1.0 — what works today`, and update the SEO section to append:

```markdown
- `wp_seo_analyze_post` — readability (Flesch-Kincaid ES/EN/PT) + keyword density + headings hierarchy lint + length stats; optional focus_keyword for presence check
- `wp_seo_suggest_internal_links` — ranked related-post suggestions from a keyword or post_id; title matches weighted 3x over excerpt + recency boost
```

Also at the top of the README, after the badges, replace the status line with:

```markdown
**Status:** v1.0.0 release candidate — all 33 tools implemented, 264 tests, full release pipeline ready.
```

- [ ] **Step 9.5: Commit and tag**

```bash
git add src/tools/seo/index.ts README.md
git commit -m "feat(tools/seo): register analyze_post + suggest_internal_links (33 tools total)

This completes the v1.0 toolset specified in the design.

Refs: docs/superpowers/specs/2026-06-01-mcp-wordpress-design.md"

git tag -a v1.0.0-rc1 -m "Release candidate: complete toolset (33 tools)

All categories implemented:
- system (3): health_check, get_site_info, detect_page_builder
- posts (8): list, get, create, update, publish, schedule, delete, get_revisions
- pages (5): list, get, create, update, delete
- media (4): list, upload, set_alt_text, delete
- taxonomies (5): list_categories, create_category, list_tags, create_tag, assign_to_post
- search (1): search_posts
- seo (5): detect_provider, get_meta, set_meta, analyze_post, suggest_internal_links
- bulk (2): find_replace, update_seo

Plus the mcp-wordpress-bridge PHP companion plugin.

semantic-release will tag v1.0.0 on push to main and publish to npm."
git tag --list
```

---

## Done with Plan 8

At this point you have:
- **33 tools total** — the complete toolset specified in the design
- **264 unit tests passing** (estimated; adjust if any analyzer tests count differently)
- 4 pure analyzer modules with no external dependencies
- Tag `v1.0.0-rc1`

## To ship v1.0.0 to npm

1. Configure `NPM_TOKEN` secret in GitHub repo settings.
2. Push to `main`. The Release workflow runs semantic-release, which:
   - Examines commits with Conventional Commits format.
   - Calculates the next version (this push includes `feat:` and possibly breaking changes; if you want v1.0.0 explicitly, include a `BREAKING CHANGE:` footer in any commit message OR force the version via `[major]` in a commit body).
   - Updates `CHANGELOG.md`, publishes to npm as `@iamsamuelfraga/mcp-wordpress@1.0.0`, and creates a GitHub Release with the companion plugin `.zip` attached.

After v1.0.0 is on npm, users install with:

```bash
npm install -g @iamsamuelfraga/mcp-wordpress
```

And configure in Claude Desktop with their WP URL + Application Password. Done.
