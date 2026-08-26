import { describe, expect, it } from "vitest";
import { translateIfNeeded } from "./translate";
import { isEnrichmentJobTarget } from "./jobs";

describe("translateIfNeeded", () => {
  it("skips Latin text and empty values without calling the translator", async () => {
    const calls: string[] = [];
    const translate = async (text: string) => {
      calls.push(text);
      return `en:${text}`;
    };
    expect(await translateIfNeeded("Homemade noodles tonight", translate)).toBeNull();
    expect(await translateIfNeeded("  ", translate)).toBeNull();
    expect(await translateIfNeeded(null, translate)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("translates non-Latin captions and hashtag names", async () => {
    expect(await translateIfNeeded("自制面条", async (text) => `en:${text}`)).toBe(
      "en:自制面条",
    );
    expect(await translateIfNeeded("面条", async (text) => "noodles")).toBe(
      "noodles",
    );
  });
});

describe("enrichment job targets", () => {
  it("accepts translate and romanize without treating them as embed providers", () => {
    expect(isEnrichmentJobTarget("translate")).toBe(true);
    expect(isEnrichmentJobTarget("romanize")).toBe(true);
    expect(isEnrichmentJobTarget("fts")).toBe(false);
    expect(isEnrichmentJobTarget("local")).toBe(false);
  });
});
