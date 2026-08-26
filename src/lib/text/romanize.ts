/**
 * Transliterate display Names that use a non-Latin script.
 * Stores `Name [romanization]` in the sidecar. Does not translate meaning.
 */
import { transliterate } from "transliteration";
import {
  isMostlyArabic,
  isMostlyHan,
  isMostlyHangul,
  usesNonLatinLetters,
} from "./script";

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const HANGUL_INITIALS = [
  "g",
  "kk",
  "n",
  "d",
  "tt",
  "r",
  "m",
  "b",
  "pp",
  "s",
  "ss",
  "",
  "j",
  "jj",
  "ch",
  "k",
  "t",
  "p",
  "h",
] as const;
const HANGUL_MEDIALS = [
  "a",
  "ae",
  "ya",
  "yae",
  "eo",
  "e",
  "yeo",
  "ye",
  "o",
  "wa",
  "wae",
  "oe",
  "yo",
  "u",
  "wo",
  "we",
  "wi",
  "yu",
  "eu",
  "ui",
  "i",
] as const;
const HANGUL_FINALS = [
  "",
  "k",
  "k",
  "k",
  "n",
  "n",
  "n",
  "t",
  "l",
  "k",
  "m",
  "l",
  "l",
  "l",
  "p",
  "l",
  "m",
  "p",
  "p",
  "t",
  "t",
  "ng",
  "t",
  "t",
  "k",
  "t",
  "p",
  "t",
] as const;

const ARABIC_LETTERS: Record<string, string> = {
  ا: "a",
  أ: "a",
  إ: "i",
  آ: "aa",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "j",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "q",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  و: "u",
  ي: "i",
  ى: "a",
  ة: "a",
  ء: "",
  ئ: "i",
  ؤ: "u",
};

function titleCaseWords(value: string): string {
  return value
    .split(/(\s+)/)
    .map((part) => {
      if (!part.trim()) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("");
}

function romanizeHangul(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < HANGUL_BASE || code > HANGUL_LAST) {
      out += ch;
      continue;
    }
    const syllable = code - HANGUL_BASE;
    const initial = Math.floor(syllable / (21 * 28));
    const medial = Math.floor((syllable % (21 * 28)) / 28);
    const final = syllable % 28;
    const piece = `${HANGUL_INITIALS[initial] ?? ""}${HANGUL_MEDIALS[medial] ?? ""}${HANGUL_FINALS[final] ?? ""}`;
    out += out && !out.endsWith(" ") ? ` ${piece}` : piece;
  }
  return compactHanPinyin(titleCaseWords(out.replace(/\s+/g, " ").trim()));
}

function romanizeArabic(text: string): string {
  let out = "";
  for (const ch of text) {
    out += ARABIC_LETTERS[ch] ?? (/[\s\p{P}]/u.test(ch) ? ch : transliterate(ch));
  }
  return titleCaseWords(out.replace(/\s+/g, " ").trim());
}

function compactHanPinyin(romanized: string): string {
  const parts = romanized.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return romanized.trim();
  const family = titleCaseWords(parts[0]!);
  const given = parts
    .slice(1)
    .map((part, index) =>
      index === 0 ? titleCaseWords(part) : part.toLowerCase(),
    )
    .join("");
  return `${family} ${given}`;
}

function latinOnly(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function romanizeName(name: string | null | undefined): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  if (!usesNonLatinLetters(trimmed)) return null;

  let romanized: string;
  if (isMostlyHangul(trimmed)) romanized = romanizeHangul(trimmed);
  else if (isMostlyArabic(trimmed)) romanized = romanizeArabic(trimmed);
  else if (isMostlyHan(trimmed)) {
    romanized = compactHanPinyin(transliterate(trimmed));
  } else {
    romanized = titleCaseWords(transliterate(trimmed).replace(/\s+/g, " ").trim());
  }

  const latin = latinOnly(romanized);
  if (!latin) return null;
  if (latin.toLowerCase() === latinOnly(trimmed).toLowerCase()) return null;
  return `${trimmed} [${latin}]`;
}
