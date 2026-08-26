/**
 * Apply SCHEMA 12 sidecar fills and refresh FTS / embeddings.
 */
import { configuredProviders } from "../search/providers";
import { embeddingConfigForProvider } from "../search/embeddings";
import {
  RebuildCancelledError,
  storeEmbeddingsChunked,
} from "../search/sync-embed";
import type { Storage } from "../storage";
import type { ExportFieldSidecarPatch } from "../storage/export-fields";
import { romanizeName } from "./romanize";
import {
  TRANSLATED_LANG,
  translateIfNeeded,
  type TranslateFn,
} from "./translate";

export type FillProgress = {
  processed: number;
  total: number;
  message: string;
};

function throwIfCancelled(shouldCancel?: () => boolean) {
  if (shouldCancel?.()) throw new RebuildCancelledError();
}

function fillStartMessage(
  kind: "translation" | "romanization",
  count: number,
): string {
  if (count === 0) return `No media need ${kind}`;
  const rows = count === 1 ? "row" : "rows";
  const verb = kind === "translation" ? "Translating" : "Romanizing";
  return `${verb} ${count} media ${rows}…`;
}

async function refreshFts(storage: Storage, mediaIds: number[]) {
  if (mediaIds.length === 0) return;
  const unique = [...new Set(mediaIds)];
  const [saves, likes] = await Promise.all([
    storage.search.allSavesSearchRows(unique),
    storage.search.allLikesSearchRows(unique),
  ]);
  for (const row of saves) await storage.search.upsertItemFts(row.id, row);
  for (const row of likes) await storage.search.upsertLikedItemFts(row.id, row);
}

async function refreshEmbeddings(storage: Storage, mediaIds: number[]) {
  if (mediaIds.length === 0) return;
  const unique = [...new Set(mediaIds)];
  const [saves, likes] = await Promise.all([
    storage.search.allSavesSearchRows(unique),
    storage.search.allLikesSearchRows(unique),
  ]);
  if (saves.length > 0) {
    for (const provider of await configuredProviders("saves")) {
      const config = await embeddingConfigForProvider(provider);
      await storeEmbeddingsChunked(
        "saves",
        provider,
        saves,
        config,
        false,
        storage.search,
        { regenerate: true },
      );
    }
  }
  if (likes.length > 0) {
    for (const provider of await configuredProviders("likes")) {
      const config = await embeddingConfigForProvider(provider);
      await storeEmbeddingsChunked(
        "likes",
        provider,
        likes,
        config,
        false,
        storage.search,
        { regenerate: true },
      );
    }
  }
}

export async function fillTranslations(
  storage: Storage,
  translate: TranslateFn,
  options?: {
    shouldCancel?: () => boolean;
    onProgress?: (progress: FillProgress) => void | Promise<void>;
  },
): Promise<{ filled: number; skipped: number; embedIds: number[] }> {
  const candidates = await storage.catalog.listTranslationCandidates();
  let filled = 0;
  let skipped = 0;
  const embedIds: number[] = [];
  const ftsIds: number[] = [];
  const total = Math.max(1, candidates.length);
  await options?.onProgress?.({
    processed: 0,
    total,
    message: fillStartMessage("translation", candidates.length),
  });

  for (const [index, row] of candidates.entries()) {
    throwIfCancelled(options?.shouldCancel);
    const patch: ExportFieldSidecarPatch = { mediaId: row.id };
    if (!row.captionTranslated) {
      patch.captionTranslated = await translateIfNeeded(row.caption, translate);
    }
    if (!row.titleTranslated) {
      patch.titleTranslated = await translateIfNeeded(row.title, translate);
    }
    const hashtagTranslations: Array<{ name: string; nameTranslated: string }> =
      [];
    for (const tag of row.hashtags) {
      if (tag.nameTranslated) continue;
      const translated = await translateIfNeeded(tag.name, translate);
      if (translated) {
        hashtagTranslations.push({ name: tag.name, nameTranslated: translated });
      }
    }
    if (hashtagTranslations.length > 0) {
      patch.hashtagTranslations = hashtagTranslations;
    }
    const wroteCaptionOrTitle = Boolean(
      patch.captionTranslated || patch.titleTranslated,
    );
    const wroteAnything =
      wroteCaptionOrTitle || (patch.hashtagTranslations?.length ?? 0) > 0;
    if (wroteAnything) {
      patch.translatedLang = row.translatedLang ?? TRANSLATED_LANG;
      await storage.catalog.applyExportFieldSidecars(patch);
      filled += 1;
      ftsIds.push(row.id);
      if (wroteCaptionOrTitle) embedIds.push(row.id);
    } else {
      skipped += 1;
    }
    await options?.onProgress?.({
      processed: index + 1,
      total,
      message: `Translated ${index + 1}/${candidates.length}`,
    });
  }

  await refreshFts(storage, ftsIds);
  await refreshEmbeddings(storage, embedIds);
  return { filled, skipped, embedIds };
}

export async function fillRomanizations(
  storage: Storage,
  options?: {
    shouldCancel?: () => boolean;
    onProgress?: (progress: FillProgress) => void | Promise<void>;
  },
): Promise<{ filled: number; skipped: number }> {
  const candidates = await storage.catalog.listRomanizationCandidates();
  let filled = 0;
  let skipped = 0;
  const ftsIds: number[] = [];
  const total = Math.max(1, candidates.length);
  await options?.onProgress?.({
    processed: 0,
    total,
    message:
      candidates.length === 0
        ? "No names need romanization"
        : fillStartMessage("romanization", candidates.length),
  });

  for (const [index, row] of candidates.entries()) {
    throwIfCancelled(options?.shouldCancel);
    const patch: ExportFieldSidecarPatch = { mediaId: row.id };
    if (!row.authorNameRomanized) {
      patch.authorNameRomanized = romanizeName(row.authorName);
    }
    const partnerRomanizations: Array<{ username: string; nameRomanized: string }> =
      [];
    for (const partner of row.partners) {
      if (partner.nameRomanized) continue;
      const romanized = romanizeName(partner.name);
      if (romanized) {
        partnerRomanizations.push({
          username: partner.username,
          nameRomanized: romanized,
        });
      }
    }
    if (partnerRomanizations.length > 0) {
      patch.partnerRomanizations = partnerRomanizations;
    }
    const wrote = Boolean(
      patch.authorNameRomanized || (patch.partnerRomanizations?.length ?? 0) > 0,
    );
    if (wrote) {
      await storage.catalog.applyExportFieldSidecars(patch);
      filled += 1;
      ftsIds.push(row.id);
    } else {
      skipped += 1;
    }
    await options?.onProgress?.({
      processed: index + 1,
      total,
      message: `Romanized ${index + 1}/${candidates.length}`,
    });
  }

  await refreshFts(storage, ftsIds);
  return { filled, skipped };
}

export { refreshFts, refreshEmbeddings };
