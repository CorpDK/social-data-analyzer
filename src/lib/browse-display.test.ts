import { describe, expect, it } from "vitest";
import {
  formatAuthorName,
  formatHashtagLabel,
  formatPartnerLabel,
} from "./browse-display";

describe("browse display", () => {
  it("prefers the romanized sidecar, then Name, and keeps username separate", () => {
    expect(
      formatAuthorName({
        authorUsername: "chef.lee",
        authorName: "李宏毅",
        authorNameRomanized: "李宏毅 [Li Hongyi]",
      }),
    ).toBe("李宏毅 [Li Hongyi]");
    expect(
      formatAuthorName({
        authorUsername: "chef.lee",
        authorName: "李宏毅",
        authorNameRomanized: null,
      }),
    ).toBe("李宏毅");
    expect(
      formatAuthorName({
        authorUsername: "dana",
        authorName: null,
        authorNameRomanized: null,
      }),
    ).toBeNull();
  });

  it("keeps original hashtag identity and shows translation in parentheses", () => {
    expect(formatHashtagLabel({ name: "noodles" })).toBe("#noodles");
    expect(
      formatHashtagLabel({ name: "面条", nameTranslated: "noodles" }),
    ).toBe("#面条 (noodles)");
  });

  it("labels partners with romanized Name when present", () => {
    expect(
      formatPartnerLabel({
        username: "soybrand",
        name: "大豆会社",
        nameRomanized: "大豆会社 [Da Dou Hui She]",
      }),
    ).toBe("大豆会社 [Da Dou Hui She] (@soybrand)");
    expect(
      formatPartnerLabel({ username: "soybrand", name: "Soy Co" }),
    ).toBe("Soy Co (@soybrand)");
  });
});
