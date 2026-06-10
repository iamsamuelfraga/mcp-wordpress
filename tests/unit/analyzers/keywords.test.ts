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
    const html =
      '<h1>Best Cat Food</h1><p>Cat food is great. We love cat food.</p><h2>Why this matters</h2><p>Many reasons.</p>';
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
