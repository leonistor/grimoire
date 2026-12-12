import { DAEMON_URL, type ApiBookmarkMediaItem, type ApiBookmarkMediaSet } from "./api";

export function normaliseDaemonMediaUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  // Local daemon media is served from the UI's own origin: Vite proxies /media
  // in dev, and the daemon serves the frontend and media together in production.
  if (value.startsWith("/")) return value;
  if (value.startsWith("data:image/")) return value;

  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return null;
    const currentOrigin = typeof window !== "undefined" ? window.location.origin : new URL(DAEMON_URL).origin;
    if (parsed.origin === currentOrigin) return value;
  } catch {
    return null;
  }

  return null;
}

/**
 * Favicon to render for a bookmark: the daemon-cached media URL when it is a
 * daemon URL or a data: image, otherwise the generated letter favicon (a
 * data: SVG). External URLs (e.g. an auth-walled favicon that would render an
 * HTML error page) are never used as img sources.
 */
export function bookmarkFavicon(faviconUrl: string | null | undefined, domain: string): string {
  return normaliseDaemonMediaUrl(faviconUrl) ?? generatedFavicon(domain);
}

export function generatedFavicon(domain: string): string {
  const label = (domain.replace(/^www\./, "").match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
  const hue = Math.abs([...domain].reduce((sum, char) => sum + char.charCodeAt(0), 0)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="hsl(${hue} 48% 34%)"/><text x="16" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="white">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function normaliseMediaItem(item: ApiBookmarkMediaItem): ApiBookmarkMediaItem | null {
  const url = normaliseDaemonMediaUrl(item.url);
  if (!url) return null;
  return { ...item, url };
}

export function normaliseBookmarkMediaSet(
  media: ApiBookmarkMediaSet | null | undefined
): ApiBookmarkMediaSet | undefined {
  if (!media) return undefined;

  return {
    favicon: media.favicon ? normaliseMediaItem(media.favicon) : null,
    screenshot: media.screenshot ? normaliseMediaItem(media.screenshot) : null,
    page_screenshot: media.page_screenshot ? normaliseMediaItem(media.page_screenshot) : null,
    images: media.images.map(normaliseMediaItem).filter((item): item is ApiBookmarkMediaItem => item !== null),
  };
}

export const PLACEHOLDER_IMAGE_URL = `${import.meta.env.BASE_URL ?? "/"}placeholder.svg`;

export type PrimaryImageKind = "page-screenshot" | "screenshot" | "placeholder";

export interface PrimaryBookmarkImage {
  url: string;
  kind: PrimaryImageKind;
  alt: string;
}

/** Resolve the one image shown for a bookmark: rendered capture → OG preview → placeholder. */
export function resolvePrimaryBookmarkImage(opts: {
  pageScreenshot?: string | null;
  screenshot?: string | null;
  title: string;
  placeholderUrl?: string;
}): PrimaryBookmarkImage {
  if (opts.pageScreenshot) {
    return { url: opts.pageScreenshot, kind: "page-screenshot", alt: `Rendered capture of ${opts.title}` };
  }
  if (opts.screenshot) {
    return { url: opts.screenshot, kind: "screenshot", alt: `Preview of ${opts.title}` };
  }
  return { url: opts.placeholderUrl ?? PLACEHOLDER_IMAGE_URL, kind: "placeholder", alt: "" };
}
