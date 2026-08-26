import { loadEnvConfig } from "@next/env";
import {
  enqueueEnrichmentJob,
  enqueueExportFieldJobs,
  waitForIdleJob,
} from "../src/lib/search/jobs";
import { getStorage } from "../src/lib/storage";

loadEnvConfig(process.cwd());

async function main() {
  process.env.EMBEDDING_WORKER_INLINE ??= "1";
  await getStorage();
  const jobs = process.argv.includes("--translate")
    ? [await enqueueEnrichmentJob("translate")]
    : process.argv.includes("--romanize")
      ? [await enqueueEnrichmentJob("romanize")]
      : await enqueueExportFieldJobs();
  const queued = jobs.filter((job): job is NonNullable<typeof job> => Boolean(job));
  if (queued.length === 0) {
    console.log(
      "No translate/romanize jobs queued (nothing pending, already running, or engine switch).",
    );
    return;
  }
  console.log(
    `Queued ${queued.map((job) => `#${job.id} ${job.target}`).join(", ")}`,
  );
  const finished = await waitForIdleJob(30 * 60 * 1000);
  console.log(
    finished
      ? `Finished: ${finished.target} ${finished.state} — ${finished.message ?? ""}`
      : "Queue idle.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
