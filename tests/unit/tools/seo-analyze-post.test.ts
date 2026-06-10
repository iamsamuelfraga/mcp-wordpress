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
    const modeGuard = (client as unknown as { modeGuard: { require: ReturnType<typeof vi.fn> } })
      .modeGuard;
    expect(modeGuard.require).toHaveBeenCalledWith('read');
  });

  it('rejects non-integer post_id', async () => {
    const client = mockClient();
    const result = await seoAnalyzePostTool(client).handler({ post_id: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('validation');
  });
});
