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
    const complex =
      'Notwithstanding the considerations articulated heretofore regarding the implementation of multifaceted architectural paradigms, the operational consequences remain unequivocally indeterminate.';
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
