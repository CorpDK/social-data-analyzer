"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  parseBrowseFilterOptions,
  parseBrowseListResponse,
  parseSearchProviderInfo,
  type BrowseFilterOptions,
  type BrowseListResponse,
} from "@/lib/browse-dto";
import type {
  EmbeddingProvider,
  SearchProviderInfoDto,
} from "@/lib/search/status-dto";
import {
  formatAuthorName,
  formatHashtagLabel,
  formatPartnerLabel,
} from "@/lib/browse-display";

type Library = "saves" | "likes";

type MediaRow = {
  id: number;
  href: string;
  shortcode: string | null;
  mediaType: string;
  authorUsername: string | null;
  authorName?: string | null;
  authorNameRomanized?: string | null;
  authorUrl?: string | null;
  fbid?: string | null;
  sponsored?: boolean;
  caption?: string | null;
  captionTranslated?: string | null;
  title?: string | null;
  titleTranslated?: string | null;
  savedAt?: string | null;
  likedAt?: string | null;
  collections?: string[];
  source?: string;
  brandPartners?: Array<{
    username: string;
    name: string | null;
    url: string | null;
    nameRomanized: string | null;
    ordinal: number;
  }>;
  hashtags?: Array<{
    name: string;
    nameTranslated: string | null;
    ordinal: number;
  }>;
  membership: {
    saved: boolean;
    liked: boolean;
  };
};

type ProviderInfo = SearchProviderInfoDto;
type MediaResponse = BrowseListResponse<MediaRow>;
type FilterOptions = BrowseFilterOptions & { collections?: string[] };

const PROVIDER_STORAGE_KEYS: Record<Library, string> = {
  saves: "instagram-saves-search-provider",
  likes: "instagram-likes-search-provider",
};

const PROVIDER_LABELS: Record<EmbeddingProvider, string> = {
  local: "Local (basic)",
  ollama: "Ollama",
  openai: "OpenAI",
  voyage: "Voyage",
};

const TYPE_OPTIONS: Record<Library, ReadonlyArray<[string, string]>> = {
  saves: [
    ["all", "All"],
    ["post", "Posts"],
    ["reel", "Reels"],
    ["igtv", "IGTV"],
    ["unknown", "Unknown"],
  ],
  likes: [
    ["all", "All"],
    ["post", "Posts"],
    ["reel", "Reels"],
    ["story", "Stories"],
    ["igtv", "IGTV"],
    ["unknown", "Unknown"],
  ],
};

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function isProvider(value: string | null): value is EmbeddingProvider {
  return (
    value === "local" ||
    value === "ollama" ||
    value === "openai" ||
    value === "voyage"
  );
}

function readStoredProvider(library: Library): EmbeddingProvider | null {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(PROVIDER_STORAGE_KEYS[library]);
  return isProvider(stored) ? stored : null;
}

function resolveProvider(
  library: Library,
  providerParam: string | null,
  providers: ProviderInfo | null,
): EmbeddingProvider {
  if (
    isProvider(providerParam) &&
    (!providers || providers.available.includes(providerParam))
  ) {
    return providerParam;
  }
  const stored = readStoredProvider(library);
  if (stored && (!providers || providers.available.includes(stored))) {
    return stored;
  }
  return providers?.default ?? "local";
}

export function canonicalizeProviderQuery(
  searchKey: string,
  desired: EmbeddingProvider,
  defaultProvider: EmbeddingProvider,
): string {
  const next = new URLSearchParams(searchKey);
  if (desired === defaultProvider) next.delete("provider");
  else next.set("provider", desired);
  return next.toString();
}

export function formatBrowseTotal(
  data: Pick<MediaResponse, "total" | "totalCapped" | "searchCap">,
): string {
  const noun = data.total === 1 && !data.totalCapped ? "item" : "items";
  const cap =
    data.totalCapped && data.searchCap
      ? ` · top ${data.searchCap.toLocaleString()} matches`
      : "";
  return `${data.total.toLocaleString()}${data.totalCapped ? "+" : ""} ${noun}${cap}`;
}

export function MediaBrowser({
  library,
  keywordTech = "FTS5",
  vectorTech = "sqlite-vec",
}: {
  library: Library;
  keywordTech?: string;
  vectorTech?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [data, setData] = useState<MediaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<ProviderInfo | null>(null);
  const [filters, setFilters] = useState<FilterOptions>({ authors: [] });
  const [error, setError] = useState<string | null>(null);

  const route = `/${library}`;
  const isSaves = library === "saves";
  const q = searchParams.get("q") ?? "";
  const type = searchParams.get("type") ?? "all";
  const author = searchParams.get("author") ?? "";
  const collection = isSaves
    ? (searchParams.get("collection") ?? "")
    : "";
  const membership = searchParams.get("membership") ?? "";
  const page = Number(searchParams.get("page") ?? "1");
  const providerParam = searchParams.get("provider");
  const searchKey = searchParams.toString();
  const activeProvider = resolveProvider(library, providerParam, providers);

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (!value || value === "all") next.delete(key);
        else next.set(key, value);
      }
      if (!("page" in patch)) next.delete("page");
      if ("provider" in patch) {
        const providerValue =
          patch.provider ?? providers?.default ?? "local";
        if (isProvider(providerValue)) {
          window.localStorage.setItem(
            PROVIDER_STORAGE_KEYS[library],
            providerValue,
          );
        }
      }
      const nextKey = next.toString();
      if (nextKey === searchParams.toString()) return;
      startTransition(() => {
        router.push(nextKey ? `${route}?${nextKey}` : route);
      });
    },
    [library, providers, route, router, searchParams],
  );

  useEffect(() => {
    let cancelled = false;
    async function loadProviders() {
      try {
        const res = await fetch(`/api/search/providers?library=${library}`);
        if (!res.ok) return;
        const json = parseSearchProviderInfo(await res.json());
        if (!cancelled && json) setProviders(json);
      } catch {
        // Provider metadata is optional for rendering.
      }
    }
    void loadProviders();
    return () => {
      cancelled = true;
    };
  }, [library]);

  useEffect(() => {
    let cancelled = false;
    async function loadFilters() {
      try {
        const res = await fetch(`/api/${library}?filters=1`);
        if (!res.ok) return;
        const json = parseBrowseFilterOptions(await res.json());
        if (!cancelled && json) setFilters(json);
      } catch {
        // Filter options are optional for rendering.
      }
    }
    void loadFilters();
    return () => {
      cancelled = true;
    };
  }, [library]);

  useEffect(() => {
    if (!providers) return;
    const desired = resolveProvider(library, providerParam, providers);
    const nextKey = canonicalizeProviderQuery(
      searchKey,
      desired,
      providers.default,
    );
    window.localStorage.setItem(PROVIDER_STORAGE_KEYS[library], desired);
    if (nextKey === searchKey) return;
    startTransition(() => {
      router.replace(nextKey ? `${route}?${nextKey}` : route);
    });
  }, [library, providerParam, providers, route, router, searchKey]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setError(null);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        if (type) params.set("type", type);
        if (author) params.set("author", author);
        if (collection) params.set("collection", collection);
        if (membership) params.set("membership", membership);
        if (activeProvider) params.set("provider", activeProvider);
        params.set("page", String(page || 1));
        params.set("pageSize", "25");
        const res = await fetch(`/api/${library}?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Failed to load ${library}`);
        const json = parseBrowseListResponse<MediaRow>(await res.json());
        if (!json) throw new Error(`Invalid ${library} response`);
        if (!controller.signal.aborted) setData(json);
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Failed to load");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [
    activeProvider,
    author,
    collection,
    library,
    membership,
    page,
    q,
    type,
  ]);

  const providerOptions = providers?.available ?? ["local"];
  const showProviderControl = providerOptions.length > 1;
  const isRefreshing = pending || loading;
  const oppositeRoute = isSaves ? "/likes" : "/saves";
  const oppositeLabel = isSaves ? "Liked" : "Saved";
  const extraColumnCount = 2;

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
          Browse
        </p>
        <h1 className="font-[family-name:var(--font-fraunces)] text-4xl tracking-tight">
          {isSaves ? "Saved media" : "Liked media"}
        </h1>
        <p className="text-[var(--muted)]">
          Keyword ({keywordTech}) and semantic ({vectorTech}) search over
          creators, shortcodes, and {isSaves ? "collections" : "like sources"}.
        </p>
      </section>

      <form
        className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          updateParams({
            q: String(form.get("q") || "") || null,
            type: String(form.get("type") || "all"),
            author: String(form.get("author") || "") || null,
            collection: isSaves
              ? String(form.get("collection") || "") || null
              : null,
            membership: String(form.get("membership") || "") || null,
          });
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--muted)]">Search</span>
          <input
            name="q"
            defaultValue={q}
            placeholder={
              isSaves ? "creator, collection, shortcode…" : "creator, shortcode…"
            }
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--muted)]">Type</span>
          <select
            name="type"
            defaultValue={type}
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          >
            {TYPE_OPTIONS[library].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--muted)]">Creator</span>
          <select
            name="author"
            defaultValue={author}
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          >
            <option value="">All creators</option>
            {filters.authors.map((name) => (
              <option key={name} value={name}>
                @{name}
              </option>
            ))}
          </select>
        </label>
        {isSaves ? (
          <label className="block text-sm">
            <span className="mb-1 block text-[var(--muted)]">Collection</span>
            <select
              name="collection"
              defaultValue={collection}
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            >
              <option value="">All collections</option>
              {(filters.collections ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="block text-sm">
          <span className="mb-1 block text-[var(--muted)]">Membership</span>
          <select
            name="membership"
            defaultValue={membership}
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
          >
            <option value="">All {library}</option>
            <option value="both">Saved and liked</option>
          </select>
        </label>
        <div className="sm:col-span-2 lg:col-span-5">
          <button
            type="submit"
            className="rounded-full bg-[var(--ink)] px-4 py-2 text-sm text-[var(--surface)]"
          >
            Apply filters
          </button>
        </div>
      </form>

      {showProviderControl ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <div>
            <p className="text-sm font-medium text-[var(--ink)]">
              Semantic search provider
            </p>
            <p className="text-xs text-[var(--muted)]">
              Keyword search stays on {keywordTech}. Only the vector path changes.
            </p>
          </div>
          <div
            className="flex flex-wrap items-center gap-1 rounded-full bg-[var(--chip)] p-1"
            role="group"
            aria-label="Semantic search provider"
          >
            {providerOptions.map((option) => {
              const selected = activeProvider === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    window.localStorage.setItem(
                      PROVIDER_STORAGE_KEYS[library],
                      option,
                    );
                    updateParams({
                      provider:
                        option === providers?.default ? null : option,
                    });
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    selected
                      ? "bg-[var(--ink)] text-[var(--surface)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {PROVIDER_LABELS[option]}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex flex-col gap-1 border-b border-[var(--line)] px-4 py-3 text-sm text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
          <span>
            {data
              ? formatBrowseTotal(data)
              : "Loading…"}
            {data?.searchMode &&
            data.searchMode !== "none" &&
            q.trim() !== ""
              ? ` · ${data.searchMode} search`
              : ""}
            {data?.searchProvider && q.trim() !== ""
              ? ` · ${PROVIDER_LABELS[data.searchProvider]}`
              : ""}
            {data && isRefreshing ? " · updating" : ""}
          </span>
          {data && data.totalPages > 1 ? (
            <span>
              Page {data.page} / {data.totalPages}
            </span>
          ) : null}
        </div>
        {data?.providerFallbackReason ? (
          <p className="border-b border-[var(--line)] px-4 py-2 text-xs text-[var(--danger)]">
            {data.providerFallbackReason}
          </p>
        ) : null}

        <div
          className={`overflow-x-auto transition-opacity ${
            data && isRefreshing ? "opacity-60" : "opacity-100"
          }`}
        >
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
              <tr>
                <th className="px-4 py-3 font-medium">Creator</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Content</th>
                <th className="px-4 py-3 font-medium">
                  {isSaves ? "Saved" : "Liked"}
                </th>
                <th className="px-4 py-3 font-medium">
                  {isSaves ? "Collections" : "Source"}
                </th>
                <th className="px-4 py-3 font-medium">{oppositeLabel}</th>
                <th className="px-4 py-3 font-medium">Link</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((item) => {
                const overlaps = isSaves
                  ? item.membership.liked
                  : item.membership.saved;
                const displayName = formatAuthorName(item);
                const tags = item.hashtags ?? [];
                const partners = item.brandPartners ?? [];
                return (
                  <tr key={item.id} className="border-t border-[var(--line)]/80">
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        {displayName ? (
                          <span className="font-medium">{displayName}</span>
                        ) : null}
                        {item.authorUsername ? (
                          <Link
                            href={`${route}?author=${encodeURIComponent(item.authorUsername)}`}
                            className="font-medium hover:text-[var(--accent)]"
                          >
                            @{item.authorUsername}
                          </Link>
                        ) : displayName ? null : (
                          <span className="text-[var(--muted)]">unknown</span>
                        )}
                        {item.authorUrl ? (
                          <a
                            href={item.authorUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-[var(--accent)] hover:underline"
                          >
                            {item.authorUrl.replace(/^https?:\/\//, "")}
                          </a>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 capitalize text-[var(--muted)]">
                      {item.mediaType}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex max-w-md flex-col gap-1">
                        {item.title ? (
                          <p className="font-medium text-[var(--ink)]">
                            {item.title}
                            {item.titleTranslated ? (
                              <span className="mt-0.5 block text-xs font-normal text-[var(--muted)]">
                                {item.titleTranslated}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        {item.caption ? (
                          <p className="line-clamp-3 text-[var(--muted)]">
                            {item.caption}
                            {item.captionTranslated ? (
                              <span className="mt-0.5 block text-xs">
                                {item.captionTranslated}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        {tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {tags.map((tag) => (
                              <span
                                key={`${tag.name}-${tag.ordinal ?? 0}`}
                                className="rounded-full bg-[var(--chip)] px-2 py-0.5 text-xs"
                              >
                                {formatHashtagLabel(tag)}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {item.sponsored || partners.length > 0 ? (
                          <p className="text-xs text-[var(--muted)]">
                            {item.sponsored ? "Sponsored" : "Partners"}
                            {partners.length > 0 ? " · " : ""}
                            {partners.map((partner, index) => (
                              <span key={partner.username}>
                                {index > 0 ? ", " : ""}
                                {partner.url ? (
                                  <a
                                    href={partner.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[var(--accent)] hover:underline"
                                  >
                                    {formatPartnerLabel(partner)}
                                  </a>
                                ) : (
                                  formatPartnerLabel(partner)
                                )}
                              </span>
                            ))}
                          </p>
                        ) : null}
                        {item.fbid ? (
                          <p className="font-mono text-[11px] text-[var(--muted)]">
                            fbid {item.fbid}
                          </p>
                        ) : null}
                        {!item.title &&
                        !item.caption &&
                        tags.length === 0 &&
                        !item.sponsored &&
                        partners.length === 0 &&
                        !item.fbid ? (
                          <span className="text-[var(--muted)]">—</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {formatDate(isSaves ? item.savedAt : item.likedAt)}
                    </td>
                    <td className="px-4 py-3">
                      {isSaves ? (
                        <div className="flex flex-wrap gap-1">
                          {(item.collections ?? []).length === 0 ? (
                            <span className="text-[var(--muted)]">—</span>
                          ) : (
                            item.collections!.map((name) => (
                              <Link
                                key={name}
                                href={`${route}?collection=${encodeURIComponent(name)}`}
                                className="rounded-full bg-[var(--chip)] px-2 py-0.5 text-xs hover:bg-[var(--accent-soft)]"
                              >
                                {name}
                              </Link>
                            ))
                          )}
                        </div>
                      ) : (
                        <span className="text-[var(--muted)]">
                          {(item.source ?? "unknown").replace(/_/g, " ")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {overlaps ? (
                        <Link
                          href={`${oppositeRoute}?q=${encodeURIComponent(item.shortcode ?? item.href)}`}
                          className="inline-flex rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:underline"
                        >
                          {oppositeLabel}
                        </Link>
                      ) : (
                        <span className="text-[var(--muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent)] hover:underline"
                      >
                        Open
                      </a>
                    </td>
                  </tr>
                );
              })}
              {data && data.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={5 + extraColumnCount}
                    className="px-4 py-10 text-center text-[var(--muted)]"
                  >
                    No {library} match these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {data && data.totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-[var(--line)] px-4 py-3">
            <button
              type="button"
              disabled={data.page <= 1}
              className="rounded-full border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-40"
              onClick={() => updateParams({ page: String(data.page - 1) })}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={data.page >= data.totalPages}
              className="rounded-full border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-40"
              onClick={() => updateParams({ page: String(data.page + 1) })}
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
