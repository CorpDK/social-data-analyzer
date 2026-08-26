/**
 * Script helpers for SCHEMA 12 sidecars.
 * Detection is in-process Unicode — no stored script lookup table.
 */

const LATIN_LETTER = /\p{Script=Latin}/u;
const ANY_LETTER = /\p{L}/u;
const HAN_CHAR = /\p{Script=Han}/u;
const HANGUL_CHAR = /\p{Script=Hangul}/u;
const ARABIC_CHAR = /\p{Script=Arabic}/u;
const CYRILLIC_CHAR = /\p{Script=Cyrillic}/u;

export function usesNonLatinLetters(text: string): boolean {
  for (const ch of text) {
    if (ANY_LETTER.test(ch) && !LATIN_LETTER.test(ch)) return true;
  }
  return false;
}

/** Captions / titles / hashtag names that still need a meaning translation. */
export function needsTranslation(text: string | null | undefined): boolean {
  const trimmed = text?.trim();
  if (!trimmed) return false;
  return usesNonLatinLetters(trimmed);
}

export function isMostlyHan(text: string): boolean {
  const letters = [...text].filter((ch) => ANY_LETTER.test(ch));
  if (letters.length === 0) return false;
  return letters.every((ch) => HAN_CHAR.test(ch));
}

export function isMostlyHangul(text: string): boolean {
  const letters = [...text].filter((ch) => ANY_LETTER.test(ch));
  if (letters.length === 0) return false;
  return letters.every((ch) => HANGUL_CHAR.test(ch));
}

export function isMostlyArabic(text: string): boolean {
  const letters = [...text].filter((ch) => ANY_LETTER.test(ch));
  if (letters.length === 0) return false;
  return letters.every((ch) => ARABIC_CHAR.test(ch));
}

export function isMostlyCyrillic(text: string): boolean {
  const letters = [...text].filter((ch) => ANY_LETTER.test(ch));
  if (letters.length === 0) return false;
  return letters.every((ch) => CYRILLIC_CHAR.test(ch));
}
