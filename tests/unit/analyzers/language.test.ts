import { describe, it, expect } from 'vitest';
import { detectLanguage } from '../../../src/analyzers/language.js';

describe('detectLanguage', () => {
  it('detects Spanish from stopword overlap', () => {
    const text = 'El gato come pescado en la cocina y bebe agua de la fuente todos los dias';
    expect(detectLanguage(text)).toBe('es');
  });

  it('detects English from stopword overlap', () => {
    const text = 'The cat eats fish in the kitchen and drinks water from the fountain every day';
    expect(detectLanguage(text)).toBe('en');
  });

  it('detects Portuguese from stopword overlap', () => {
    const text = 'O gato come peixe na cozinha e bebe água da fonte todos os dias da semana';
    expect(detectLanguage(text)).toBe('pt');
  });

  it('defaults to en when input is too short', () => {
    expect(detectLanguage('hi')).toBe('en');
  });

  it('respects explicit hint', () => {
    const text = 'The cat eats fish';
    expect(detectLanguage(text, 'pt')).toBe('pt');
  });
});
