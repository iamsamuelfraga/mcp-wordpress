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
