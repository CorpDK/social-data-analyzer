import { describe, expect, it } from "vitest";
import { romanizeName } from "./romanize";
import { needsTranslation, usesNonLatinLetters } from "./script";

describe("script detection", () => {
  it("treats Latin (including accents) as not needing romanization", () => {
    expect(usesNonLatinLetters("Instagram")).toBe(false);
    expect(usesNonLatinLetters("José")).toBe(false);
    expect(needsTranslation("Sunday cook")).toBe(false);
  });

  it("detects CJK, Arabic, Cyrillic, and Hangul", () => {
    expect(usesNonLatinLetters("李宏毅")).toBe(true);
    expect(usesNonLatinLetters("محمد")).toBe(true);
    expect(usesNonLatinLetters("Александр")).toBe(true);
    expect(usesNonLatinLetters("김민수")).toBe(true);
    expect(needsTranslation("自制面条")).toBe(true);
  });
});

describe("romanizeName", () => {
  it("stores Name [romanization] for non-Latin scripts and leaves Latin null", () => {
    expect(romanizeName("李宏毅")).toBe("李宏毅 [Li Hongyi]");
    expect(romanizeName("Александр")).toBe("Александр [Aleksandr]");
    expect(romanizeName("김민수")).toBe("김민수 [Gim Minsu]");
    expect(romanizeName("Instagram")).toBeNull();
    expect(romanizeName("")).toBeNull();
    expect(romanizeName("   ")).toBeNull();
  });

  it("romanizes Arabic letters to Latin without translating meaning", () => {
    const value = romanizeName("محمد");
    expect(value).toBe("محمد [Mhmd]");
    expect(value).not.toMatch(/Muhammad the Prophet/i);
  });
});
