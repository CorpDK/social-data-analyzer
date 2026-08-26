/**
 * FTS5 upsert / remove / count helpers for saves + likes search docs.
 * Extracted from sync.ts; embedding sync orchestration stays there.
 */
import type Database from "better-sqlite3";
import {
  buildLikedSearchDocument,
  buildSearchDocument,
  type LikedSearchableItem,
  type SearchableItem,
} from "./document";
import {
  ALL_VECTOR_INDEXES,
  type SearchLibrary,
  vectorTableName,
} from "./library";
import { vectorTableDimensions } from "./sync-vec-store";

export function upsertItemFts(
  itemId: number,
  item: SearchableItem,
  sqlite: Database.Database,
) {
  const doc = buildSearchDocument(item);
  sqlite.prepare(`DELETE FROM saved_items_fts WHERE rowid = ?`).run(itemId);
  sqlite
    .prepare(
      `INSERT INTO saved_items_fts(
        rowid, author_username, shortcode, media_key, media_type, collections,
        author_name, author_name_romanized, brand_partners, caption,
        caption_translated, title, title_translated, hashtags, hashtags_translated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      itemId,
      doc.authorUsername,
      doc.shortcode,
      doc.mediaKey,
      doc.mediaType,
      doc.collections,
      doc.authorName,
      doc.authorNameRomanized,
      doc.brandPartners,
      doc.caption,
      doc.captionTranslated,
      doc.title,
      doc.titleTranslated,
      doc.hashtags,
      doc.hashtagsTranslated,
    );
}

export function upsertLikedItemFts(
  itemId: number,
  item: LikedSearchableItem,
  sqlite: Database.Database,
) {
  const doc = buildLikedSearchDocument(item);
  sqlite.prepare(`DELETE FROM liked_items_fts WHERE rowid = ?`).run(itemId);
  sqlite
    .prepare(
      `INSERT INTO liked_items_fts(
        rowid, author_username, shortcode, media_key, media_type, source,
        author_name, author_name_romanized, brand_partners, caption,
        caption_translated, title, title_translated, hashtags, hashtags_translated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      itemId,
      doc.authorUsername,
      doc.shortcode,
      doc.mediaKey,
      doc.mediaType,
      doc.source,
      doc.authorName,
      doc.authorNameRomanized,
      doc.brandPartners,
      doc.caption,
      doc.captionTranslated,
      doc.title,
      doc.titleTranslated,
      doc.hashtags,
      doc.hashtagsTranslated,
    );
}

export function removeItemSearch(
  itemId: number,
  sqlite: Database.Database,
) {
  sqlite.prepare(`DELETE FROM saved_items_fts WHERE rowid = ?`).run(itemId);
  for (const index of ALL_VECTOR_INDEXES) {
    if (vectorTableDimensions("saves", index, sqlite) !== null) {
      sqlite
        .prepare(
          `DELETE FROM ${vectorTableName("saves", index)} WHERE item_id = ?`,
        )
        .run(BigInt(itemId));
    }
  }
}

export function removeLikedItemSearch(
  itemId: number,
  sqlite: Database.Database,
) {
  sqlite.prepare(`DELETE FROM liked_items_fts WHERE rowid = ?`).run(itemId);
  for (const index of ALL_VECTOR_INDEXES) {
    if (vectorTableDimensions("likes", index, sqlite) !== null) {
      sqlite
        .prepare(
          `DELETE FROM ${vectorTableName("likes", index)} WHERE item_id = ?`,
        )
        .run(BigInt(itemId));
    }
  }
}

export function ftsCount(
  library: SearchLibrary = "saves",
  sqlite: Database.Database,
): number {
  const table = library === "saves" ? "saved_items_fts" : "liked_items_fts";
  return (
    sqlite.prepare(`SELECT count(*) AS c FROM ${table}`).get() as {
      c: number;
    }
  ).c;
}
