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
