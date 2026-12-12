import { describe, expect, it } from "vitest";
import { bookmarkFavicon, generatedFavicon, resolvePrimaryBookmarkImage } from "./media-url";
import { DAEMON_URL } from "./api";

describe("bookmarkFavicon", () => {
  it("keeps daemon media paths relative to the UI origin", () => {
    expect(bookmarkFavicon("/media/bookmarks/abc/def", "example.com")).toBe(
      "/media/bookmarks/abc/def"
    );
  });

  it("keeps same-origin absolute media URLs", () => {
    expect(bookmarkFavicon(`${window.location.origin}/media/x`, "example.com")).toBe(
      `${window.location.origin}/media/x`
    );
  });

  it("keeps data: image URLs", () => {
    expect(bookmarkFavicon("data:image/png;base64,AAAA", "example.com")).toBe("data:image/png;base64,AAAA");
  });

  it("falls back to the generated data: SVG for external URLs (auth-walled favicons)", () => {
    const result = bookmarkFavicon("https://auth.example.com/favicon.ico", "example.com");
    expect(result.startsWith("data:image/svg+xml,")).toBe(true);
    expect(result).toBe(generatedFavicon("example.com"));
  });

  it("falls back to the generated data: SVG when there is no favicon URL", () => {
    expect(bookmarkFavicon(null, "example.com")).toBe(generatedFavicon("example.com"));
    expect(bookmarkFavicon(undefined, "example.com")).toBe(generatedFavicon("example.com"));
  });

  it("rejects non-http URLs and credentials-bearing daemon URLs", () => {
    expect(bookmarkFavicon("javascript:alert(1)", "example.com")).toBe(generatedFavicon("example.com"));
    expect(bookmarkFavicon(`${DAEMON_URL.replace("http://", "http://user:pass@")}/media/x`, "example.com")).toBe(
      generatedFavicon("example.com")
    );
  });
});

describe("resolvePrimaryBookmarkImage", () => {
  it("prefers the rendered capture", () => {
    expect(resolvePrimaryBookmarkImage({
      pageScreenshot: "/media/capture",
      screenshot: "/media/og",
      title: "Example",
      placeholderUrl: "/placeholder.svg",
    })).toEqual({ url: "/media/capture", kind: "page-screenshot", alt: "Rendered capture of Example" });
  });

  it("falls back to the OG preview", () => {
    expect(resolvePrimaryBookmarkImage({
      pageScreenshot: null,
      screenshot: "/media/og",
      title: "Example",
      placeholderUrl: "/placeholder.svg",
    })).toEqual({ url: "/media/og", kind: "screenshot", alt: "Preview of Example" });
  });

  it("falls back to the placeholder with a custom base URL", () => {
    expect(resolvePrimaryBookmarkImage({
      title: "Example",
      placeholderUrl: "/app/placeholder.svg",
    })).toEqual({ url: "/app/placeholder.svg", kind: "placeholder", alt: "" });
  });
});
