export type SearchableItem = {
  authorUsername: string | null;
  shortcode: string | null;
  mediaKey: string;
  mediaType: string;
  collections: string[];
  authorName?: string | null;
  authorNameRomanized?: string | null;
  brandPartners?: string[];
  caption?: string | null;
  captionTranslated?: string | null;
  title?: string | null;
  titleTranslated?: string | null;
  hashtags?: string[];
  hashtagsTranslated?: string[];
};

export type LikedSearchableItem = {
  authorUsername: string | null;
  shortcode: string | null;
  mediaKey: string;
  mediaType: string;
  source: string;
  authorName?: string | null;
  authorNameRomanized?: string | null;
  brandPartners?: string[];
  caption?: string | null;
  captionTranslated?: string | null;
  title?: string | null;
  titleTranslated?: string | null;
  hashtags?: string[];
  hashtagsTranslated?: string[];
};

type MediaSearchableItem = Pick<
  SearchableItem,
  | "authorUsername"
  | "shortcode"
  | "mediaKey"
  | "mediaType"
  | "caption"
  | "captionTranslated"
  | "title"
  | "titleTranslated"
>;

/** Stable embedding input shared by Saves and Likes membership projections. */
export function buildMediaEmbeddingText(item: MediaSearchableItem): string {
  return [
    item.authorUsername ?? "",
    item.shortcode ?? "",
    item.mediaKey,
    item.mediaType,
    item.caption ?? "",
    item.captionTranslated ?? "",
    item.title ?? "",
    item.titleTranslated ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildSearchDocument(item: SearchableItem): {
  authorUsername: string;
  shortcode: string;
  mediaKey: string;
  mediaType: string;
  collections: string;
  authorName: string;
  authorNameRomanized: string;
  brandPartners: string;
  caption: string;
  captionTranslated: string;
  title: string;
  titleTranslated: string;
  hashtags: string;
  hashtagsTranslated: string;
  combined: string;
} {
  const authorUsername = item.authorUsername ?? "";
  const shortcode = item.shortcode ?? "";
  const mediaKey = item.mediaKey;
  const mediaType = item.mediaType;
  const collections = item.collections.filter(Boolean).join(" ");
  const authorName = item.authorName ?? "";
  const authorNameRomanized = item.authorNameRomanized ?? "";
  const brandPartners = (item.brandPartners ?? []).filter(Boolean).join(" ");
  const caption = item.caption ?? "";
  const captionTranslated = item.captionTranslated ?? "";
  const title = item.title ?? "";
  const titleTranslated = item.titleTranslated ?? "";
  const hashtags = (item.hashtags ?? []).filter(Boolean).join(" ");
  const hashtagsTranslated = (item.hashtagsTranslated ?? []).filter(Boolean).join(" ");
  const combined = buildMediaEmbeddingText(item);

  return {
    authorUsername,
    shortcode,
    mediaKey,
    mediaType,
    collections,
    authorName,
    authorNameRomanized,
    brandPartners,
    caption,
    captionTranslated,
    title,
    titleTranslated,
    hashtags,
    hashtagsTranslated,
    combined,
  };
}

export function buildLikedSearchDocument(item: LikedSearchableItem): {
  authorUsername: string;
  shortcode: string;
  mediaKey: string;
  mediaType: string;
  source: string;
  authorName: string;
  authorNameRomanized: string;
  brandPartners: string;
  caption: string;
  captionTranslated: string;
  title: string;
  titleTranslated: string;
  hashtags: string;
  hashtagsTranslated: string;
  combined: string;
} {
  const authorUsername = item.authorUsername ?? "";
  const shortcode = item.shortcode ?? "";
  const mediaKey = item.mediaKey;
  const mediaType = item.mediaType;
  const source = item.source ?? "";
  const authorName = item.authorName ?? "";
  const authorNameRomanized = item.authorNameRomanized ?? "";
  const brandPartners = (item.brandPartners ?? []).filter(Boolean).join(" ");
  const caption = item.caption ?? "";
  const captionTranslated = item.captionTranslated ?? "";
  const title = item.title ?? "";
  const titleTranslated = item.titleTranslated ?? "";
  const hashtags = (item.hashtags ?? []).filter(Boolean).join(" ");
  const hashtagsTranslated = (item.hashtagsTranslated ?? []).filter(Boolean).join(" ");
  const combined = buildMediaEmbeddingText(item);

  return {
    authorUsername,
    shortcode,
    mediaKey,
    mediaType,
    source,
    authorName,
    authorNameRomanized,
    brandPartners,
    caption,
    captionTranslated,
    title,
    titleTranslated,
    hashtags,
    hashtagsTranslated,
    combined,
  };
}
