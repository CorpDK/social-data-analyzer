import type Database from "better-sqlite3";
import {
  isRomanizationCandidate,
  isTranslationCandidate,
  type ExportFieldSidecarPatch,
  type RomanizationCandidate,
  type TranslationCandidate,
} from "../export-fields";

export function listSqliteTranslationCandidates(
  sqlite: Database.Database,
): TranslationCandidate[] {
  const rows = sqlite
    .prepare(
      `SELECT m.id, m.caption, m.caption_translated AS captionTranslated,
              m.title, m.title_translated AS titleTranslated,
              m.translated_lang AS translatedLang,
              EXISTS(SELECT 1 FROM saved s WHERE s.media_id = m.id) AS saved,
              EXISTS(SELECT 1 FROM liked l WHERE l.media_id = m.id) AS liked
       FROM media m
       WHERE (
         (m.caption IS NOT NULL AND trim(m.caption) != '' AND m.caption_translated IS NULL)
         OR (m.title IS NOT NULL AND trim(m.title) != '' AND m.title_translated IS NULL)
         OR EXISTS (
           SELECT 1 FROM media_hashtags h
           WHERE h.media_id = m.id AND h.name_translated IS NULL
         )
       )
       ORDER BY m.id`,
    )
    .all() as Array<{
    id: number;
    caption: string | null;
    captionTranslated: string | null;
    title: string | null;
    titleTranslated: string | null;
    translatedLang: string | null;
    saved: number;
    liked: number;
  }>;
  const tags = loadHashtags(
    sqlite,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    caption: row.caption,
    captionTranslated: row.captionTranslated,
    title: row.title,
    titleTranslated: row.titleTranslated,
    translatedLang: row.translatedLang,
    hashtags: tags.get(row.id) ?? [],
    saved: Boolean(row.saved),
    liked: Boolean(row.liked),
  })).filter(isTranslationCandidate);
}

export function listSqliteRomanizationCandidates(
  sqlite: Database.Database,
): RomanizationCandidate[] {
  const rows = sqlite
    .prepare(
      `SELECT m.id, m.author_name AS authorName,
              m.author_name_romanized AS authorNameRomanized,
              EXISTS(SELECT 1 FROM saved s WHERE s.media_id = m.id) AS saved,
              EXISTS(SELECT 1 FROM liked l WHERE l.media_id = m.id) AS liked
       FROM media m
       WHERE (
         (m.author_name IS NOT NULL AND trim(m.author_name) != ''
          AND m.author_name_romanized IS NULL)
         OR EXISTS (
           SELECT 1 FROM media_brand_partners p
           WHERE p.media_id = m.id
             AND p.name IS NOT NULL AND trim(p.name) != ''
             AND p.name_romanized IS NULL
         )
       )
       ORDER BY m.id`,
    )
    .all() as Array<{
    id: number;
    authorName: string | null;
    authorNameRomanized: string | null;
    saved: number;
    liked: number;
  }>;
  const partners = loadPartners(
    sqlite,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    id: row.id,
    authorName: row.authorName,
    authorNameRomanized: row.authorNameRomanized,
    partners: partners.get(row.id) ?? [],
    saved: Boolean(row.saved),
    liked: Boolean(row.liked),
  })).filter(isRomanizationCandidate);
}

export function applySqliteExportFieldSidecars(
  sqlite: Database.Database,
  patch: ExportFieldSidecarPatch,
) {
  const apply = sqlite.transaction(() => {
    if (patch.captionTranslated != null) {
      sqlite
        .prepare(
          `UPDATE media SET caption_translated = ?, updated_at = unixepoch()
           WHERE id = ? AND caption_translated IS NULL`,
        )
        .run(patch.captionTranslated, patch.mediaId);
    }
    if (patch.titleTranslated != null) {
      sqlite
        .prepare(
          `UPDATE media SET title_translated = ?, updated_at = unixepoch()
           WHERE id = ? AND title_translated IS NULL`,
        )
        .run(patch.titleTranslated, patch.mediaId);
    }
    if (patch.translatedLang != null) {
      sqlite
        .prepare(
          `UPDATE media SET translated_lang = ?, updated_at = unixepoch()
           WHERE id = ? AND translated_lang IS NULL`,
        )
        .run(patch.translatedLang, patch.mediaId);
    }
    if (patch.authorNameRomanized != null) {
      sqlite
        .prepare(
          `UPDATE media SET author_name_romanized = ?, updated_at = unixepoch()
           WHERE id = ? AND author_name_romanized IS NULL`,
        )
        .run(patch.authorNameRomanized, patch.mediaId);
    }
    if (patch.hashtagTranslations) {
      const stmt = sqlite.prepare(
        `UPDATE media_hashtags SET name_translated = ?
         WHERE media_id = ? AND name = ? AND name_translated IS NULL`,
      );
      for (const tag of patch.hashtagTranslations) {
        stmt.run(tag.nameTranslated, patch.mediaId, tag.name);
      }
    }
    if (patch.partnerRomanizations) {
      const stmt = sqlite.prepare(
        `UPDATE media_brand_partners SET name_romanized = ?
         WHERE media_id = ? AND username = ? AND name_romanized IS NULL`,
      );
      for (const partner of patch.partnerRomanizations) {
        stmt.run(partner.nameRomanized, patch.mediaId, partner.username);
      }
    }
  });
  apply();
}

function loadHashtags(sqlite: Database.Database, ids: number[]) {
  const byItem = new Map<
    number,
    Array<{ name: string; nameTranslated: string | null }>
  >();
  if (ids.length === 0) return byItem;
  const rows = sqlite
    .prepare(
      `SELECT media_id AS mediaId, name, name_translated AS nameTranslated
       FROM media_hashtags
       WHERE media_id IN (${ids.map(() => "?").join(", ")})
       ORDER BY ordinal`,
    )
    .all(...ids) as Array<{
    mediaId: number;
    name: string;
    nameTranslated: string | null;
  }>;
  for (const row of rows) {
    const list = byItem.get(row.mediaId) ?? [];
    list.push({ name: row.name, nameTranslated: row.nameTranslated });
    byItem.set(row.mediaId, list);
  }
  return byItem;
}

function loadPartners(sqlite: Database.Database, ids: number[]) {
  const byItem = new Map<
    number,
    Array<{ username: string; name: string | null; nameRomanized: string | null }>
  >();
  if (ids.length === 0) return byItem;
  const rows = sqlite
    .prepare(
      `SELECT media_id AS mediaId, username, name,
              name_romanized AS nameRomanized
       FROM media_brand_partners
       WHERE media_id IN (${ids.map(() => "?").join(", ")})
       ORDER BY ordinal`,
    )
    .all(...ids) as Array<{
    mediaId: number;
    username: string;
    name: string | null;
    nameRomanized: string | null;
  }>;
  for (const row of rows) {
    const list = byItem.get(row.mediaId) ?? [];
    list.push({
      username: row.username,
      name: row.name,
      nameRomanized: row.nameRomanized,
    });
    byItem.set(row.mediaId, list);
  }
  return byItem;
}
