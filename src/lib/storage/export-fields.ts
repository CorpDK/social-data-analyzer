/** Shared SCHEMA 12 sidecar fill types. Columns already exist — no DDL. */

import { needsTranslation, usesNonLatinLetters } from "../text/script";

export type TranslationHashtagCandidate = {
  name: string;
  nameTranslated: string | null;
};

export type TranslationCandidate = {
  id: number;
  caption: string | null;
  captionTranslated: string | null;
  title: string | null;
  titleTranslated: string | null;
  translatedLang: string | null;
  hashtags: TranslationHashtagCandidate[];
  saved: boolean;
  liked: boolean;
};

export type RomanizationPartnerCandidate = {
  username: string;
  name: string | null;
  nameRomanized: string | null;
};

export type RomanizationCandidate = {
  id: number;
  authorName: string | null;
  authorNameRomanized: string | null;
  partners: RomanizationPartnerCandidate[];
  saved: boolean;
  liked: boolean;
};

export type ExportFieldSidecarPatch = {
  mediaId: number;
  captionTranslated?: string | null;
  titleTranslated?: string | null;
  translatedLang?: string | null;
  authorNameRomanized?: string | null;
  hashtagTranslations?: Array<{ name: string; nameTranslated: string }>;
  partnerRomanizations?: Array<{ username: string; nameRomanized: string }>;
};

export function isTranslationCandidate(row: TranslationCandidate): boolean {
  return (
    (!row.captionTranslated && needsTranslation(row.caption)) ||
    (!row.titleTranslated && needsTranslation(row.title)) ||
    row.hashtags.some(
      (tag) => !tag.nameTranslated && needsTranslation(tag.name),
    )
  );
}

export function isRomanizationCandidate(row: RomanizationCandidate): boolean {
  return (
    (!row.authorNameRomanized &&
      Boolean(row.authorName && usesNonLatinLetters(row.authorName))) ||
    row.partners.some(
      (partner) =>
        !partner.nameRomanized &&
        Boolean(partner.name && usesNonLatinLetters(partner.name)),
    )
  );
}
