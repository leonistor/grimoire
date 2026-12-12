import { memo, useState } from "react";
import { resolvePrimaryBookmarkImage } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import type { UIBookmark } from "@/hooks/use-bookmarks";

interface BookmarkGalleryCardProps {
  bookmark: UIBookmark;
  onClick: (bookmark: UIBookmark) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
}

const MAX_TAGS = 3;

/**
 * Image-first card for the gallery (masonry) view. A single native button, so
 * Tab / Enter / Space work with no extra key handling. The image follows the
 * rendered-capture → OG-preview → placeholder fallback chain.
 */
function BookmarkGalleryCardView({ bookmark, onClick, selectionMode, selected, onToggleSelect }: BookmarkGalleryCardProps) {
  // Track which URL failed so a refreshed capture or preview gets a fresh attempt.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const primaryImage = resolvePrimaryBookmarkImage({
    pageScreenshot: bookmark.pageScreenshot !== failedUrl ? bookmark.pageScreenshot : null,
    screenshot: bookmark.screenshot !== failedUrl ? bookmark.screenshot : null,
    title: bookmark.title,
  });
  const tags = bookmark.tags.slice(0, MAX_TAGS);

  const handleActivate = () => {
    if (selectionMode) onToggleSelect?.(bookmark.id);
    else onClick(bookmark);
  };

  return (
    <article className="mb-3 break-inside-avoid" data-testid="gallery-card">
      <button
        type="button"
        onClick={handleActivate}
        aria-pressed={selectionMode ? !!selected : undefined}
        aria-label={`${selectionMode ? "Select" : "Open"} ${bookmark.title}`}
        className={cn(
          "group relative block w-full overflow-hidden rounded-lg border bg-card text-left shadow-sm transition-shadow",
          "hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          selected && "ring-2 ring-primary",
        )}
      >
        <img
          src={primaryImage.url}
          alt={primaryImage.alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(primaryImage.url)}
          className="block h-auto min-h-24 w-full bg-muted"
        />
        <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/80 via-black/50 to-transparent p-3 pt-8 text-white">
          <span className="line-clamp-2 block text-sm font-medium leading-snug">{bookmark.title}</span>
          <span className="block truncate text-xs text-white/80">{bookmark.domain}</span>
          {tags.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span key={tag} className="rounded-md bg-secondary px-1.5 py-0 text-[10px] font-semibold text-secondary-foreground">
                  {tag}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
    </article>
  );
}

export const BookmarkGalleryCard = memo(BookmarkGalleryCardView);
