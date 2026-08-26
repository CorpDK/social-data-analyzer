import type { Pool } from "pg";
import {
  isRomanizationCandidate,
  isTranslationCandidate,
  type ExportFieldSidecarPatch,
  type RomanizationCandidate,
  type TranslationCandidate,
} from "../export-fields";

export async function listPostgresTranslationCandidates(
  pool: Pool,
): Promise<TranslationCandidate[]> {
  const rows = await pool.query<{
    id: number;
    caption: string | null;
    caption_translated: string | null;
    title: string | null;
    title_translated: string | null;
    translated_lang: string | null;
    saved: boolean;
    liked: boolean;
  }>(
    `SELECT m.id, m.caption, m.caption_translated, m.title, m.title_translated,
            m.translated_lang,
            EXISTS(SELECT 1 FROM saved s WHERE s.media_id = m.id) AS saved,
            EXISTS(SELECT 1 FROM liked l WHERE l.media_id = m.id) AS liked
     FROM media m
     WHERE (
       (m.caption IS NOT NULL AND btrim(m.caption) <> '' AND m.caption_translated IS NULL)
       OR (m.title IS NOT NULL AND btrim(m.title) <> '' AND m.title_translated IS NULL)
       OR EXISTS (
         SELECT 1 FROM media_hashtags h
         WHERE h.media_id = m.id AND h.name_translated IS NULL
       )
     )
     ORDER BY m.id`,
  );
  const tags = await loadHashtags(
    pool,
    rows.rows.map((row) => row.id),
  );
  return rows.rows.map((row) => ({
    id: row.id,
    caption: row.caption,
    captionTranslated: row.caption_translated,
    title: row.title,
    titleTranslated: row.title_translated,
    translatedLang: row.translated_lang,
    hashtags: tags.get(row.id) ?? [],
    saved: Boolean(row.saved),
    liked: Boolean(row.liked),
  })).filter(isTranslationCandidate);
}

export async function listPostgresRomanizationCandidates(
  pool: Pool,
): Promise<RomanizationCandidate[]> {
  const rows = await pool.query<{
    id: number;
    author_name: string | null;
    author_name_romanized: string | null;
    saved: boolean;
    liked: boolean;
  }>(
    `SELECT m.id, m.author_name, m.author_name_romanized,
            EXISTS(SELECT 1 FROM saved s WHERE s.media_id = m.id) AS saved,
            EXISTS(SELECT 1 FROM liked l WHERE l.media_id = m.id) AS liked
     FROM media m
     WHERE (
       (m.author_name IS NOT NULL AND btrim(m.author_name) <> ''
        AND m.author_name_romanized IS NULL)
       OR EXISTS (
         SELECT 1 FROM media_brand_partners p
         WHERE p.media_id = m.id
           AND p.name IS NOT NULL AND btrim(p.name) <> ''
           AND p.name_romanized IS NULL
       )
     )
     ORDER BY m.id`,
  );
  const partners = await loadPartners(
    pool,
    rows.rows.map((row) => row.id),
  );
  return rows.rows.map((row) => ({
    id: row.id,
    authorName: row.author_name,
    authorNameRomanized: row.author_name_romanized,
    partners: partners.get(row.id) ?? [],
    saved: Boolean(row.saved),
    liked: Boolean(row.liked),
  })).filter(isRomanizationCandidate);
}

export async function applyPostgresExportFieldSidecars(
  pool: Pool,
  patch: ExportFieldSidecarPatch,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (patch.captionTranslated != null) {
      await client.query(
        `UPDATE media SET caption_translated = $1, updated_at = now()
         WHERE id = $2 AND caption_translated IS NULL`,
        [patch.captionTranslated, patch.mediaId],
      );
    }
    if (patch.titleTranslated != null) {
      await client.query(
        `UPDATE media SET title_translated = $1, updated_at = now()
         WHERE id = $2 AND title_translated IS NULL`,
        [patch.titleTranslated, patch.mediaId],
      );
    }
    if (patch.translatedLang != null) {
      await client.query(
        `UPDATE media SET translated_lang = $1, updated_at = now()
         WHERE id = $2 AND translated_lang IS NULL`,
        [patch.translatedLang, patch.mediaId],
      );
    }
    if (patch.authorNameRomanized != null) {
      await client.query(
        `UPDATE media SET author_name_romanized = $1, updated_at = now()
         WHERE id = $2 AND author_name_romanized IS NULL`,
        [patch.authorNameRomanized, patch.mediaId],
      );
    }
    if (patch.hashtagTranslations) {
      for (const tag of patch.hashtagTranslations) {
        await client.query(
          `UPDATE media_hashtags SET name_translated = $1
           WHERE media_id = $2 AND name = $3 AND name_translated IS NULL`,
          [tag.nameTranslated, patch.mediaId, tag.name],
        );
      }
    }
    if (patch.partnerRomanizations) {
      for (const partner of patch.partnerRomanizations) {
        await client.query(
          `UPDATE media_brand_partners SET name_romanized = $1
           WHERE media_id = $2 AND username = $3 AND name_romanized IS NULL`,
          [partner.nameRomanized, patch.mediaId, partner.username],
        );
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function loadHashtags(pool: Pool, ids: number[]) {
  const byItem = new Map<
    number,
    Array<{ name: string; nameTranslated: string | null }>
  >();
  if (ids.length === 0) return byItem;
  const result = await pool.query<{
    media_id: number;
    name: string;
    name_translated: string | null;
  }>(
    `SELECT media_id, name, name_translated
     FROM media_hashtags WHERE media_id = ANY($1::int[])
     ORDER BY ordinal`,
    [ids],
  );
  for (const row of result.rows) {
    const list = byItem.get(row.media_id) ?? [];
    list.push({ name: row.name, nameTranslated: row.name_translated });
    byItem.set(row.media_id, list);
  }
  return byItem;
}

async function loadPartners(pool: Pool, ids: number[]) {
  const byItem = new Map<
    number,
    Array<{ username: string; name: string | null; nameRomanized: string | null }>
  >();
  if (ids.length === 0) return byItem;
  const result = await pool.query<{
    media_id: number;
    username: string;
    name: string | null;
    name_romanized: string | null;
  }>(
    `SELECT media_id, username, name, name_romanized
     FROM media_brand_partners WHERE media_id = ANY($1::int[])
     ORDER BY ordinal`,
    [ids],
  );
  for (const row of result.rows) {
    const list = byItem.get(row.media_id) ?? [];
    list.push({
      username: row.username,
      name: row.name,
      nameRomanized: row.name_romanized,
    });
    byItem.set(row.media_id, list);
  }
  return byItem;
}
