export type BrowseAuthor = {
  authorUsername: string | null;
  authorName?: string | null;
  authorNameRomanized?: string | null;
};

export type BrowseHashtag = {
  name: string;
  nameTranslated?: string | null;
  ordinal?: number;
};

export type BrowsePartner = {
  username: string;
  name?: string | null;
  url?: string | null;
  nameRomanized?: string | null;
  ordinal?: number;
};

/** Display name uses the romanized sidecar when present (`Name [romanization]`). */
export function formatAuthorName(item: BrowseAuthor): string | null {
  const romanized = item.authorNameRomanized?.trim();
  if (romanized) return romanized;
  const name = item.authorName?.trim();
  return name || null;
}

export function formatHashtagLabel(tag: BrowseHashtag): string {
  const name = tag.name.startsWith("#") ? tag.name : `#${tag.name}`;
  const translated = tag.nameTranslated?.trim();
  return translated ? `${name} (${translated})` : name;
}

export function formatPartnerLabel(partner: BrowsePartner): string {
  const display = partner.nameRomanized?.trim() || partner.name?.trim();
  const handle = partner.username ? `@${partner.username}` : "";
  if (display && handle) return `${display} (${handle})`;
  return display || handle;
}
