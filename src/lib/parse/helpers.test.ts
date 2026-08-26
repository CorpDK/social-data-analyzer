import { describe, expect, it } from "vitest";
import { readMediaFieldsFromLabelValues } from "./helpers";
import { parseExportJsonFiles } from "./saves";

const ownerAndContentLabels = [
  {
    title: "Owner",
    dict: [
      {
        dict: [
          { label: "Username", value: "chef.lee" },
          { label: "Name", value: "李宏毅" },
          { label: "URL", value: "https://example.com/lee" },
        ],
      },
    ],
  },
  { label: "Caption", value: "Homemade noodles tonight" },
  { label: "Title", value: "Sunday cook" },
  {
    title: "Hashtags",
    dict: [{ dict: [{ label: "Name", value: "noodles" }] }],
  },
  {
    title: "Brand partner",
    dict: [
      {
        dict: [
          { label: "Username", value: "soybrand" },
          { label: "Name", value: "Soy Co" },
          { label: "URL", href: "https://soy.example" },
        ],
      },
    ],
  },
  { label: "URL", href: "https://www.instagram.com/p/NoodlePost/" },
];

describe("export media fields", () => {
  it("reads owner extras, caption, title, hashtags, and brand partners", () => {
    const fields = readMediaFieldsFromLabelValues(ownerAndContentLabels);
    expect(fields.authorUsername).toBe("chef.lee");
    expect(fields.authorName).toBe("李宏毅");
    expect(fields.authorUrl).toBe("https://example.com/lee");
    expect(fields.caption).toBe("Homemade noodles tonight");
    expect(fields.title).toBe("Sunday cook");
    expect(fields.hashtags.map((tag) => tag.name)).toEqual(["noodles"]);
    expect(fields.brandPartners).toEqual([
      {
        username: "soybrand",
        name: "Soy Co",
        url: "https://soy.example",
        ordinal: 0,
      },
    ]);
  });

  it("marks sponsored only when a brand-partner username exists", () => {
    const result = parseExportJsonFiles([
      {
        name: "your_instagram_activity/saved/saved_posts.json",
        content: JSON.stringify({
          saved_saved_media: [
            {
              fbid: "17920376850408382",
              title: "ignored",
              label_values: ownerAndContentLabels,
            },
          ],
        }),
      },
    ]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.fbid).toBe("17920376850408382");
    expect(result.items[0]?.sponsored).toBe(true);
    expect(result.items[0]?.brandPartners?.[0]?.username).toBe("soybrand");
  });
});
