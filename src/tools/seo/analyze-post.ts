import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { analyzeReadability } from '../../analyzers/readability.js';
import { analyzeKeywords, type AnalyzeKeywordsOptions } from '../../analyzers/keywords.js';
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
      const keywordsOpts: AnalyzeKeywordsOptions = input.focus_keyword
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
