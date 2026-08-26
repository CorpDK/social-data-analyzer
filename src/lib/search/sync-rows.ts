/**
 * Row-load helpers for embedding sync (chunked IN() lookups).
 * Extracted from sync.ts — behavior-preserving move.
 */
import type Database from "better-sqlite3";
import type { LikedSearchableItem, SearchableItem } from "./document";

/**
 * Max bind params per `IN (...)` clause. SQLite's default
 * SQLITE_MAX_VARIABLE_NUMBER is often 32766 (sometimes 999); staying well
 * under avoids silent "too many SQL variables" failures on large imports.
 */
export const SQL_IN_CLAUSE_BATCH_SIZE = 500;

export type SavesSearchRow = SearchableItem & { id: number };
export type LikesSearchRow = LikedSearchableItem & { id: number };

/** Split ids into batches safe for a single SQLite `IN (...)` clause. */
export function chunkIdsForSqlIn(
  ids: number[],
  batchSize: number = SQL_IN_CLAUSE_BATCH_SIZE,
): number[][] {
  if (ids.length === 0) return [];
  const size = Math.max(1, Math.floor(batchSize));
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function mapSavesSearchRow(row: unknown): SavesSearchRow {
  const typed = row as Omit<
    SavesSearchRow,
    "collections" | "brandPartners" | "hashtags" | "hashtagsTranslated"
  > & {
    collections: string;
    brandPartners: string;
    hashtags: string;
    hashtagsTranslated: string;
  };
  return {
    ...typed,
    collections: typed.collections
      ? typed.collections.split("\u001f").filter(Boolean)
      : [],
    brandPartners: typed.brandPartners
      ? typed.brandPartners.split(" ").filter(Boolean)
      : [],
    hashtags: typed.hashtags ? typed.hashtags.split(" ").filter(Boolean) : [],
    hashtagsTranslated: typed.hashtagsTranslated
      ? typed.hashtagsTranslated.split(" ").filter(Boolean)
      : [],
  };
}

function querySavesSearchRowsBatch(
  sqlite: Database.Database,
  itemIds?: number[],
): SavesSearchRow[] {
  const where = itemIds
    ? `WHERE m.id IN (${itemIds.map(() => "?").join(", ")})`
    : "";
  return sqlite
    .prepare(
      `SELECT
        m.id,
        m.author_username AS authorUsername,
        m.shortcode AS shortcode,
        m.media_key AS mediaKey,
        m.media_type AS mediaType,
        m.author_name AS authorName,
        m.author_name_romanized AS authorNameRomanized,
        m.caption AS caption,
        m.caption_translated AS captionTranslated,
        m.title AS title,
        m.title_translated AS titleTranslated,
        COALESCE(group_concat(ic.collection_name, char(31)), '') AS collections,
        COALESCE((SELECT group_concat(username, ' ') FROM media_brand_partners WHERE media_id = m.id), '') AS brandPartners,
        COALESCE((SELECT group_concat(name, ' ') FROM media_hashtags WHERE media_id = m.id), '') AS hashtags,
        COALESCE((SELECT group_concat(name_translated, ' ') FROM media_hashtags WHERE media_id = m.id AND name_translated IS NOT NULL), '') AS hashtagsTranslated
      FROM saved s
      JOIN media m ON m.id = s.media_id
      LEFT JOIN item_collections ic ON ic.item_id = m.id
      ${where}
      GROUP BY m.id`,
    )
    .all(...(itemIds ?? []))
    .map(mapSavesSearchRow);
}

/**
 * Load saves rows for embedding. When `itemIds` is provided, queries are
 * chunked so large imports never hit SQLite's bind-variable limit.
 * Exported for tests (synthetic >32k id sets).
 */
export function allSavesSearchRows(
  sqlite: Database.Database,
  itemIds?: number[],
): SavesSearchRow[] {
  if (itemIds?.length === 0) return [];
  if (!itemIds) return querySavesSearchRowsBatch(sqlite);
  const out: SavesSearchRow[] = [];
  for (const batch of chunkIdsForSqlIn(itemIds)) {
    out.push(...querySavesSearchRowsBatch(sqlite, batch));
  }
  return out;
}

function queryLikesSearchRowsBatch(
  sqlite: Database.Database,
  itemIds?: number[],
): LikesSearchRow[] {
  const where = itemIds
    ? `WHERE m.id IN (${itemIds.map(() => "?").join(", ")})`
    : "";
  return sqlite
    .prepare(
      `SELECT
        m.id,
        m.author_username AS authorUsername,
        m.shortcode AS shortcode,
        m.media_key AS mediaKey,
        m.media_type AS mediaType,
        l.source AS source,
        m.author_name AS authorName,
        m.author_name_romanized AS authorNameRomanized,
        m.caption AS caption,
        m.caption_translated AS captionTranslated,
        m.title AS title,
        m.title_translated AS titleTranslated,
        COALESCE((SELECT group_concat(username, ' ') FROM media_brand_partners WHERE media_id = m.id), '') AS brandPartners,
        COALESCE((SELECT group_concat(name, ' ') FROM media_hashtags WHERE media_id = m.id), '') AS hashtags,
        COALESCE((SELECT group_concat(name_translated, ' ') FROM media_hashtags WHERE media_id = m.id AND name_translated IS NOT NULL), '') AS hashtagsTranslated
      FROM liked l
      JOIN media m ON m.id = l.media_id
      ${where}`,
    )
    .all(...(itemIds ?? []))
    .map((row) => {
      const typed = row as LikesSearchRow & {
        brandPartners: string;
        hashtags: string;
        hashtagsTranslated: string;
      };
      return {
        ...typed,
        brandPartners: typed.brandPartners
          ? typed.brandPartners.split(" ").filter(Boolean)
          : [],
        hashtags: typed.hashtags ? typed.hashtags.split(" ").filter(Boolean) : [],
        hashtagsTranslated: typed.hashtagsTranslated
          ? typed.hashtagsTranslated.split(" ").filter(Boolean)
          : [],
      };
    });
}

/**
 * Load likes rows for embedding. Chunks `IN (...)` when filtering by ids.
 * Exported for tests (synthetic >32k id sets).
 */
export function allLikesSearchRows(
  sqlite: Database.Database,
  itemIds?: number[],
): LikesSearchRow[] {
  if (itemIds?.length === 0) return [];
  if (!itemIds) return queryLikesSearchRowsBatch(sqlite);
  const out: LikesSearchRow[] = [];
  for (const batch of chunkIdsForSqlIn(itemIds)) {
    out.push(...queryLikesSearchRowsBatch(sqlite, batch));
  }
  return out;
}
