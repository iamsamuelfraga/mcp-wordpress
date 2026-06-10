import { detectLanguage } from './language.js';
import type { Language } from './stopwords.js';

export type FRESLevel =
  | 'very_easy'
  | 'easy'
  | 'fairly_easy'
  | 'standard'
  | 'fairly_difficult'
  | 'difficult'
  | 'very_difficult';

export interface ReadabilityResult {
  language: Language;
  word_count: number;
  sentence_count: number;
  syllable_count: number;
  score: number;
  grade: number;
  level: FRESLevel;
}

export function fresLevel(score: number): FRESLevel {
  if (score >= 90) return 'very_easy';
  if (score >= 80) return 'easy';
  if (score >= 70) return 'fairly_easy';
  if (score >= 60) return 'standard';
  if (score >= 50) return 'fairly_difficult';
  if (score >= 30) return 'difficult';
  return 'very_difficult';
}

function countSentences(text: string): number {
  const matches = text.match(/[.!?]+(?=\s|$)/g);
  return matches ? matches.length : 0;
}

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[a-záéíóúüñàâãçéêíóôõú']+/giu) ?? [];
}

function countSyllablesEN(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length === 0) return 0;
  if (w.length <= 3) return 1;
  // Group consecutive vowels as one syllable.
  const groups = w.match(/[aeiouy]+/g);
  let count = groups ? groups.length : 0;
  // Silent trailing 'e' adjustment.
  if (w.endsWith('e') && !w.endsWith('le') && count > 1) count -= 1;
  return Math.max(1, count);
}

function countSyllablesESPT(word: string): number {
  // Spanish/Portuguese: count vowel groups (excluding 'u' after 'q'/'g' before 'e'/'i').
  const w = word
    .toLowerCase()
    .replace(/qu([eiéí])/g, 'q$1')
    .replace(/gu([eiéí])/g, 'g$1');
  const groups = w.match(/[aeiouáéíóúü]+/gi);
  return Math.max(1, groups ? groups.length : 1);
}

function countSyllables(word: string, language: Language): number {
  return language === 'en' ? countSyllablesEN(word) : countSyllablesESPT(word);
}

export function analyzeReadability(text: string, language?: Language): ReadabilityResult {
  const lang = detectLanguage(text, language);
  const words = tokenizeWords(text);
  const sentences = countSentences(text);
  let syllables = 0;
  for (const w of words) {
    syllables += countSyllables(w, lang);
  }
  if (words.length === 0 || sentences === 0) {
    return {
      language: lang,
      word_count: words.length,
      sentence_count: sentences,
      syllable_count: syllables,
      score: 0,
      grade: 0,
      level: 'very_difficult',
    };
  }
  // Standard Flesch Reading Ease (English-tuned but used cross-lingually as a heuristic).
  const wordsPerSentence = words.length / sentences;
  const syllablesPerWord = syllables / words.length;
  const score = 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord;
  const grade = 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59;
  return {
    language: lang,
    word_count: words.length,
    sentence_count: sentences,
    syllable_count: syllables,
    score: Math.round(score * 10) / 10,
    grade: Math.round(grade * 10) / 10,
    level: fresLevel(score),
  };
}
