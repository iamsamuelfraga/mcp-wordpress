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
    issues.push({
      type: 'no_headings',
      message: 'The content has no headings at all (no <h1>-<h6>).',
    });
    return { headings, total_headings: 0, h1_count: 0, issues };
  }

  if (h1Count === 0) {
    issues.push({
      type: 'missing_h1',
      message: 'No <h1> heading found. Every page should have exactly one <h1>.',
    });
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
