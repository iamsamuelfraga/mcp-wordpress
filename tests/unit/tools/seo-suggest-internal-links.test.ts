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
    request: vi.fn((path: string) => {
      if (path.startsWith('/wp/v2/posts/') && !path.includes('?')) {
        return Promise.resolve(postForKeyword);
      }
      return Promise.resolve(searchResult);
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
      content: {
        rendered: '<p>Cats love pesto and tomatoes.</p>',
        raw: '<p>Cats love pesto and tomatoes.</p>',
        protected: false,
      },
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
    const result = await seoSuggestInternalLinksTool(client).handler({
      post_id: 1,
      keyword: 'cat',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const data = result.data as { suggestions: Array<{ post_id: number }> };
      expect(data.suggestions.find((s) => s.post_id === 1)).toBeUndefined();
    }
  });

  it('requires read tier', async () => {
    const client = mockClient();
    await seoSuggestInternalLinksTool(client).handler({ keyword: 'cat' });
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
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
