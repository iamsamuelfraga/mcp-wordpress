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
    expect(stripHtml('<p>Visible</p><script>alert(1)</script><style>p{color:red}</style>')).toBe(
      'Visible'
    );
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
