import { STOPWORDS, type Language } from './stopwords.js';

const LANG_ORDER: Language[] = ['es', 'en', 'pt'];

export function detectLanguage(text: string, hint?: Language): Language {
  if (hint) return hint;
  const tokens = text.toLowerCase().match(/[a-záéíóúüñàâãçéêíóôõú]+/giu) ?? [];
  if (tokens.length < 5) return 'en';
  const scores: Record<Language, number> = { es: 0, en: 0, pt: 0 };
  for (const tok of tokens) {
    for (const lang of LANG_ORDER) {
      if (STOPWORDS[lang].has(tok)) scores[lang] += 1;
    }
  }
  // Highest score wins, tiebreak in LANG_ORDER (es first by convention).
  let best: Language = 'en';
  let bestScore = -1;
  for (const lang of LANG_ORDER) {
    if (scores[lang] > bestScore) {
      best = lang;
      bestScore = scores[lang];
    }
  }
  return best;
}
