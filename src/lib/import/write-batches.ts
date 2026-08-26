import { and, eq, ne } from "drizzle-orm";
import { getDb, getSqlite, schema } from "../db";
import { IMPORT_WRITE_BATCH_SIZE } from "../import-limits";
import type { ParsedLikedItem, ParsedSavedItem } from "../parse-export";
import { upsertItemFts, upsertLikedItemFts } from "../search/sync";
import type { FileSchemaCatalogEntry } from "../json-schema-infer";
import { emitProgress, throwIfCancelled, yieldToEventLoop } from "./progress";
import type { ImportRunOptions } from "./types";

const {
  media,
  saved,
  itemCollections,
  importSchemas,
  liked,
  mediaBrandPartners,
  mediaHashtags,
} = schema;

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

type MediaContentItem = {
  fbid?: string | null;
  authorName?: string | null;
  authorUrl?: string | null;
  sponsored?: boolean;
  caption?: string | null;
  title?: string | null;
  brandPartners?: Array<{
    username: string;
    name: string | null;
    url: string | null;
    ordinal: number;
  }>;
  hashtags?: Array<{ name: string; ordinal: number }>;
};

function fillText(
  incoming: string | null | undefined,
  current: string | null | undefined,
): string | null {
  return incoming?.trim() ? incoming.trim() : (current ?? null);
}

function persistMediaContent(
  tx: DbTx,
  mediaId: number,
  item: MediaContentItem,
  current: {
    fbid: string | null;
    authorName: string | null;
    authorUrl: string | null;
    sponsored: boolean;
    caption: string | null;
    title: string | null;
  },
) {
  let nextFbid = fillText(item.fbid, current.fbid);
  if (nextFbid) {
    const taken = tx
      .select({ id: media.id })
      .from(media)
      .where(and(eq(media.fbid, nextFbid), ne(media.id, mediaId)))
      .get();
    if (taken) nextFbid = current.fbid;
  }
  const partners = item.brandPartners ?? [];
  const hashtags = item.hashtags ?? [];
  if (partners.length > 0) {
    tx.delete(mediaBrandPartners)
      .where(eq(mediaBrandPartners.mediaId, mediaId))
      .run();
    for (const partner of partners) {
      tx.insert(mediaBrandPartners)
        .values({
          mediaId,
          username: partner.username,
          name: partner.name,
          url: partner.url,
          ordinal: partner.ordinal,
        })
        .onConflictDoUpdate({
          target: [mediaBrandPartners.mediaId, mediaBrandPartners.username],
          set: {
            name: partner.name,
            url: partner.url,
            ordinal: partner.ordinal,
          },
        })
        .run();
    }
  }
  if (hashtags.length > 0) {
    tx.delete(mediaHashtags).where(eq(mediaHashtags.mediaId, mediaId)).run();
    for (const tag of hashtags) {
      tx.insert(mediaHashtags)
        .values({
          mediaId,
          name: tag.name,
          ordinal: tag.ordinal,
        })
        .onConflictDoUpdate({
          target: [mediaHashtags.mediaId, mediaHashtags.name],
          set: { ordinal: tag.ordinal },
        })
        .run();
    }
  }
  const partnerCount = tx
    .select()
    .from(mediaBrandPartners)
    .where(eq(mediaBrandPartners.mediaId, mediaId))
    .all().length;
  const sponsored = Boolean(item.sponsored) || partnerCount > 0 || current.sponsored;
  tx.update(media)
    .set({
      fbid: nextFbid,
      authorName: fillText(item.authorName, current.authorName),
      authorUrl: fillText(item.authorUrl, current.authorUrl),
      caption: fillText(item.caption, current.caption),
      title: fillText(item.title, current.title),
      sponsored,
      updatedAt: new Date(),
    })
    .where(eq(media.id, mediaId))
    .run();
  const row = tx.select().from(media).where(eq(media.id, mediaId)).get()!;
  const partnerRows = tx
    .select()
    .from(mediaBrandPartners)
    .where(eq(mediaBrandPartners.mediaId, mediaId))
    .all();
  const tagRows = tx
    .select()
    .from(mediaHashtags)
    .where(eq(mediaHashtags.mediaId, mediaId))
    .all();
  return {
    authorName: row.authorName,
    authorNameRomanized: row.authorNameRomanized,
    caption: row.caption,
    captionTranslated: row.captionTranslated,
    title: row.title,
    titleTranslated: row.titleTranslated,
    brandPartners: partnerRows.map((partner) => partner.username),
    hashtags: tagRows.map((tag) => tag.name),
    hashtagsTranslated: tagRows
      .map((tag) => tag.nameTranslated)
      .filter((value): value is string => Boolean(value)),
  };
}

export function persistImportSchemas(
  importId: number,
  catalog: FileSchemaCatalogEntry[],
) {
  const db = getDb();
  db.delete(importSchemas).where(eq(importSchemas.importId, importId)).run();

  for (const entry of catalog) {
    db.insert(importSchemas)
      .values({
        importId,
        filePath: entry.filePath,
        byteSize: entry.byteSize,
        truncatedRead: entry.truncatedRead,
        topLevelType: entry.topLevelType,
        schemaJson: JSON.stringify({
          schema: entry.schema,
          parseError: entry.parseError ?? null,
        }),
      })
      .run();
  }
}

function applyOneParsedItem(tx: DbTx, importId: number, item: ParsedSavedItem) {
  const sqlite = getSqlite();
  const existingMedia = tx
    .select()
    .from(media)
    .where(eq(media.mediaKey, item.mediaKey))
    .get();
  const mediaId = existingMedia
    ? existingMedia.id
    : tx
      .insert(media)
      .values({
        mediaKey: item.mediaKey,
        href: item.href,
        shortcode: item.shortcode,
        mediaType: item.mediaType,
        authorUsername: item.authorUsername,
        fbid: item.fbid ?? null,
        authorName: item.authorName ?? null,
        authorUrl: item.authorUrl ?? null,
        caption: item.caption ?? null,
        title: item.title ?? null,
        sponsored: Boolean(item.sponsored) || (item.brandPartners?.length ?? 0) > 0,
      })
      .returning({ id: media.id })
      .get().id;

  const currentMedia = existingMedia ?? {
    id: mediaId,
    mediaKey: item.mediaKey,
    href: item.href,
    shortcode: item.shortcode,
    mediaType: item.mediaType,
    authorUsername: item.authorUsername,
    fbid: item.fbid ?? null,
    authorName: item.authorName ?? null,
    authorUrl: item.authorUrl ?? null,
    sponsored: Boolean(item.sponsored),
    caption: item.caption ?? null,
    title: item.title ?? null,
  };
  const shouldUpdateAuthor =
    !!item.authorUsername &&
    (!currentMedia.authorUsername ||
      item.authorUsername !== currentMedia.authorUsername);
  const shouldUpdateType =
    item.mediaType !== "unknown" && item.mediaType !== currentMedia.mediaType;
  const shouldUpdateHref = item.href !== currentMedia.href;
  if (existingMedia && (shouldUpdateAuthor || shouldUpdateType || shouldUpdateHref)) {
    tx.update(media)
      .set({
        href: shouldUpdateHref ? item.href : currentMedia.href,
        authorUsername: shouldUpdateAuthor
          ? item.authorUsername
          : currentMedia.authorUsername,
        mediaType: shouldUpdateType ? item.mediaType : currentMedia.mediaType,
        updatedAt: new Date(),
      })
      .where(eq(media.id, mediaId))
      .run();
  }

  const existing = tx.select().from(saved).where(eq(saved.mediaId, mediaId)).get();
  if (!existing) {
    tx.insert(saved)
      .values({
        mediaId,
        savedAt: item.savedAt,
        firstSeenImportId: importId,
        lastSeenImportId: importId,
      })
      .run();
  } else {
    const shouldUpdateSavedAt =
      item.savedAt &&
      (!existing.savedAt || item.savedAt.getTime() > existing.savedAt.getTime());
    tx.update(saved)
      .set({
        lastSeenImportId: importId,
        savedAt: shouldUpdateSavedAt ? item.savedAt : existing.savedAt,
        updatedAt: new Date(),
      })
      .where(eq(saved.mediaId, mediaId))
      .run();
  }
  const existingCollections = tx
    .select()
    .from(itemCollections)
    .where(eq(itemCollections.itemId, mediaId))
    .all()
    .map((row) => row.collectionName);
  const newCollections = item.collections
    .map((name) => name.trim())
    .filter((name) => name && !existingCollections.includes(name));
  for (const name of newCollections) {
    tx.insert(itemCollections)
      .values({ itemId: mediaId, collectionName: name })
      .onConflictDoNothing()
      .run();
  }
  const nextAuthor = shouldUpdateAuthor ? item.authorUsername : currentMedia.authorUsername;
  const nextType = shouldUpdateType ? item.mediaType : currentMedia.mediaType;
  const content = persistMediaContent(tx, mediaId, item, {
    fbid: currentMedia.fbid ?? null,
    authorName: currentMedia.authorName ?? null,
    authorUrl: currentMedia.authorUrl ?? null,
    sponsored: currentMedia.sponsored ?? false,
    caption: currentMedia.caption ?? null,
    title: currentMedia.title ?? null,
  });
  upsertItemFts(mediaId, {
    authorUsername: nextAuthor,
    shortcode: currentMedia.shortcode,
    mediaKey: currentMedia.mediaKey,
    mediaType: nextType,
    collections: [...existingCollections, ...newCollections],
    ...content,
  }, sqlite);
  const changed = !existing || !existingMedia || shouldUpdateAuthor ||
    shouldUpdateType || shouldUpdateHref || newCollections.length > 0 ||
    Boolean(item.savedAt && (!existing?.savedAt || item.savedAt > existing.savedAt));
  return { kind: changed ? (existing ? "updated" as const : "added" as const) : "skipped" as const, id: mediaId };
}

function applyOneLikedItem(tx: DbTx, importId: number, item: ParsedLikedItem) {
  const sqlite = getSqlite();
  if (
    item.source === "liked_comments" ||
    item.mediaType === "comment" ||
    item.mediaKey.startsWith("comment:")
  ) {
    return { kind: "skipped" as const, id: null };
  }
  const mediaType = item.mediaType as Exclude<typeof item.mediaType, "comment">;
  const existingMedia = tx
    .select()
    .from(media)
    .where(eq(media.mediaKey, item.mediaKey))
    .get();
  const mediaId = existingMedia
    ? existingMedia.id
    : tx.insert(media)
      .values({
        mediaKey: item.mediaKey,
        href: item.href,
        shortcode: item.shortcode,
        mediaType,
        authorUsername: item.authorUsername,
        fbid: item.fbid ?? null,
        authorName: item.authorName ?? null,
        authorUrl: item.authorUrl ?? null,
        caption: item.caption ?? null,
        title: item.title ?? null,
        sponsored: Boolean(item.sponsored) || (item.brandPartners?.length ?? 0) > 0,
      })
      .returning({ id: media.id }).get().id;
  const currentMedia = existingMedia ?? {
    id: mediaId, mediaKey: item.mediaKey, href: item.href,
    shortcode: item.shortcode, mediaType,
    authorUsername: item.authorUsername,
    fbid: item.fbid ?? null,
    authorName: item.authorName ?? null,
    authorUrl: item.authorUrl ?? null,
    sponsored: Boolean(item.sponsored),
    caption: item.caption ?? null,
    title: item.title ?? null,
  };
  const shouldUpdateAuthor =
    !!item.authorUsername &&
    (!currentMedia.authorUsername ||
      item.authorUsername !== currentMedia.authorUsername);
  const shouldUpdateType =
    mediaType !== "unknown" && mediaType !== currentMedia.mediaType;
  const shouldUpdateHref = item.href !== currentMedia.href;
  if (existingMedia && (shouldUpdateAuthor || shouldUpdateType || shouldUpdateHref)) {
    tx.update(media).set({
      href: shouldUpdateHref ? item.href : currentMedia.href,
      authorUsername: shouldUpdateAuthor ? item.authorUsername : currentMedia.authorUsername,
      mediaType: shouldUpdateType ? mediaType : currentMedia.mediaType,
      updatedAt: new Date(),
    }).where(eq(media.id, mediaId)).run();
  }
  const existing = tx.select().from(liked).where(eq(liked.mediaId, mediaId)).get();
  const shouldUpdateLikedAt = Boolean(item.likedAt &&
    (!existing?.likedAt || item.likedAt.getTime() > existing.likedAt.getTime()));
  const shouldUpdateSource = Boolean(existing && item.source !== existing.source);
  if (!existing) {
    tx.insert(liked).values({
      mediaId, likedAt: item.likedAt, source: item.source as "liked_posts" | "story_likes",
      firstSeenImportId: importId, lastSeenImportId: importId,
    }).run();
  } else {
    tx.update(liked).set({
      lastSeenImportId: importId,
      likedAt: shouldUpdateLikedAt ? item.likedAt : existing.likedAt,
      source: item.source as "liked_posts" | "story_likes",
      updatedAt: new Date(),
    }).where(eq(liked.mediaId, mediaId)).run();
  }
  const nextAuthor = shouldUpdateAuthor ? item.authorUsername : currentMedia.authorUsername;
  const nextType = shouldUpdateType ? mediaType : currentMedia.mediaType;
  const content = persistMediaContent(tx, mediaId, item, {
    fbid: currentMedia.fbid ?? null,
    authorName: currentMedia.authorName ?? null,
    authorUrl: currentMedia.authorUrl ?? null,
    sponsored: currentMedia.sponsored ?? false,
    caption: currentMedia.caption ?? null,
    title: currentMedia.title ?? null,
  });
  upsertLikedItemFts(mediaId, {
    authorUsername: nextAuthor, shortcode: currentMedia.shortcode,
    mediaKey: currentMedia.mediaKey, mediaType: nextType,
    source: item.source,
    ...content,
  }, sqlite);
  const changed = !existing || !existingMedia || shouldUpdateLikedAt ||
    shouldUpdateSource || shouldUpdateAuthor || shouldUpdateType || shouldUpdateHref;
  return { kind: changed ? (existing ? "updated" as const : "added" as const) : "skipped" as const, id: mediaId };
}

export async function applyParsedItems(
  importId: number,
  items: ParsedSavedItem[],
  options?: ImportRunOptions,
) {
  const db = getDb();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const changedIds: number[] = [];
  const total = items.length;
  const batchSize = Math.max(1, IMPORT_WRITE_BATCH_SIZE);

  await emitProgress(options?.onProgress, {
    phase: "writing",
    processed: 0,
    total: Math.max(1, total),
    message: `Writing ${total} item${total === 1 ? "" : "s"}…`,
    details: {
      importId,
      itemsParsed: total,
      itemsAdded: 0,
      itemsUpdated: 0,
      itemsSkipped: 0,
    },
  });

  for (let i = 0; i < items.length; i += batchSize) {
    throwIfCancelled(options?.shouldCancel);
    const batch = items.slice(i, i + batchSize);
    const outcomes = db.transaction((tx) =>
      batch.map((item) => applyOneParsedItem(tx, importId, item)),
    );

    for (const outcome of outcomes) {
      if (outcome.kind === "added") {
        added += 1;
        changedIds.push(outcome.id);
      } else if (outcome.kind === "updated") {
        updated += 1;
        changedIds.push(outcome.id);
      } else {
        skipped += 1;
      }
    }

    const processed = Math.min(i + batch.length, total);
    if (processed === total || processed % batchSize === 0 || processed % 20 === 0) {
      await emitProgress(options?.onProgress, {
        phase: "writing",
        processed,
        total: Math.max(1, total),
        message: `Writing items… ${processed}/${total} (added ${added}, updated ${updated}, skipped ${skipped})`,
        details: {
          importId,
          itemsParsed: total,
          itemsAdded: added,
          itemsUpdated: updated,
          itemsSkipped: skipped,
        },
      });
    }
    await yieldToEventLoop();
  }

  return { added, updated, skipped, changedIds };
}

export async function applyLikedItems(
  importId: number,
  items: ParsedLikedItem[],
  options?: ImportRunOptions,
) {
  const db = getDb();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const changedIds: number[] = [];
  const total = items.length;
  const batchSize = Math.max(1, IMPORT_WRITE_BATCH_SIZE);

  if (total === 0) {
    return { added: 0, updated: 0, skipped: 0, changedIds };
  }

  await emitProgress(options?.onProgress, {
    phase: "writing",
    processed: 0,
    total: Math.max(1, total),
    message: `Writing ${total} liked item${total === 1 ? "" : "s"}…`,
    details: {
      importId,
      likesParsed: total,
      likesAdded: 0,
      likesUpdated: 0,
      likesSkipped: 0,
    },
  });

  for (let i = 0; i < items.length; i += batchSize) {
    throwIfCancelled(options?.shouldCancel);
    const batch = items.slice(i, i + batchSize);
    const outcomes = db.transaction((tx) =>
      batch.map((item) => applyOneLikedItem(tx, importId, item)),
    );

    for (const outcome of outcomes) {
      if (outcome.kind === "added") {
        added += 1;
        changedIds.push(outcome.id);
      } else if (outcome.kind === "updated") {
        updated += 1;
        changedIds.push(outcome.id);
      } else {
        skipped += 1;
      }
    }

    const processed = Math.min(i + batch.length, total);
    if (
      processed === total ||
      processed % batchSize === 0 ||
      processed % 50 === 0
    ) {
      await emitProgress(options?.onProgress, {
        phase: "writing",
        processed,
        total: Math.max(1, total),
        message: `Writing likes… ${processed}/${total} (added ${added}, updated ${updated}, skipped ${skipped})`,
        details: {
          importId,
          likesParsed: total,
          likesAdded: added,
          likesUpdated: updated,
          likesSkipped: skipped,
        },
      });
    }
    await yieldToEventLoop();
  }

  return { added, updated, skipped, changedIds };
}
