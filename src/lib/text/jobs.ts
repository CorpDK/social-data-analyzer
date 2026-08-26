/**
 * Enqueue / run SCHEMA 12 translate + romanize jobs on the embedding_jobs queue.
 */
import { getStorage } from "../storage";
import { createTranslator } from "./translate";
import { fillRomanizations, fillTranslations } from "./fill";

export const ENRICHMENT_JOB_TARGETS = ["translate", "romanize"] as const;
export type EnrichmentJobTarget = (typeof ENRICHMENT_JOB_TARGETS)[number];

export function isEnrichmentJobTarget(
  value: string,
): value is EnrichmentJobTarget {
  return value === "translate" || value === "romanize";
}

export async function runEnrichmentJob(args: {
  target: EnrichmentJobTarget;
  shouldCancel: () => boolean;
  onProgress: (progress: {
    phase: "preparing" | "fts" | "embedding" | "storing" | "done";
    processed: number;
    total: number;
    message?: string;
  }) => void | Promise<void>;
}): Promise<{ processed: number; message: string }> {
  const storage = await getStorage();
  if (args.target === "romanize") {
    const result = await fillRomanizations(storage, {
      shouldCancel: args.shouldCancel,
      onProgress: (progress) =>
        args.onProgress({
          phase: "storing",
          processed: progress.processed,
          total: progress.total,
          message: progress.message,
        }),
    });
    return {
      processed: result.filled,
      message: `Romanized ${result.filled} row${result.filled === 1 ? "" : "s"} (${result.skipped} skipped)`,
    };
  }

  const translate = await createTranslator();
  if (!translate) {
    const pending = await storage.catalog.listTranslationCandidates();
    await args.onProgress({
      phase: "done",
      processed: 0,
      total: Math.max(1, pending.length),
      message:
        "No translator configured (OpenAI key, or INSTAGRAM_SAVES_TRANSLATE_MODEL + Ollama). Sidecars left null.",
    });
    return {
      processed: 0,
      message:
        "No translator configured; caption/title/hashtag sidecars left null",
    };
  }

  const result = await fillTranslations(storage, translate, {
    shouldCancel: args.shouldCancel,
    onProgress: (progress) =>
      args.onProgress({
        phase: "storing",
        processed: progress.processed,
        total: progress.total,
        message: progress.message,
      }),
  });
  return {
    processed: result.filled,
    message: `Translated ${result.filled} row${result.filled === 1 ? "" : "s"} (${result.skipped} skipped)`,
  };
}

