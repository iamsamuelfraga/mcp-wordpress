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
          const analysis = analyzeKeywords(
            `${sourcePost.title?.rendered ?? ''} ${text}`,
            language,
            { limit: 1 }
          );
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
