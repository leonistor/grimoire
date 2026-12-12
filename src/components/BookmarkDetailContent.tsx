import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDraftAutosave } from "@/hooks/use-draft-autosave";
import { clearDraft, editDraftKey, isStringDraft, loadDraft } from "@/lib/draft-storage";
import { createCategory, listCategories, type ApiCategory } from "@/lib/api";
import { bookmarkKeys, UIBookmark as Bookmark } from "@/hooks/use-bookmarks";
import { Combobox, type ComboboxItem } from "@/components/ui/combobox";
import { PipelineRecoveryPanel } from "./PipelineRecoveryPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink, Copy, Calendar, Globe, Tag, FolderOpen, Pencil, Check, X, Pin, PinOff, Archive, BookOpen, BookDashed, NotebookPen, BookmarkCheck, BookmarkX, Clock, FileText, Info, Images } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { openBookmarkExternal, recordBookmarkOpenExternal, type RecordedOpenMetrics } from "@/lib/bookmark-open";
import { resolvePrimaryBookmarkImage } from "@/lib/media-url";
import { isSafeExternalBookmarkUrl } from "@/lib/safe-url";
import { format } from "date-fns";
import ReactMarkdown, { type Components } from "react-markdown";
import { parseTagInput } from "./tag-input";

interface BookmarkDetailContentProps {
  bookmark: Bookmark;
  onUpdateTags: (id: string, tags: string[]) => void;
  /** Resolves to false when the category could not be resolved or saved. */
  onUpdateCategory: (id: string, category: string) => Promise<boolean> | boolean | void;
  onUpdateNotes: (id: string, notes: string | null) => Promise<void> | void;
  onPin?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onUnpin?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onReadLater?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onClearReadLater?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onArchive?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onMarkRead?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  onMarkUnread?: (id: string, callbacks: { onSuccess: () => void; onError: () => void }) => void;
  relatedBookmarks: Bookmark[];
  onSelectRelated: (bookmark: Bookmark) => void;
}

const extractedMarkdownComponents: Components = {
  a: ({ href, children }) =>
    isSafeExternalBookmarkUrl(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: () => null,
};

function formatSafeDate(value: string, pattern: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return format(date, pattern);
}

// cmdk cannot select an item whose value is the empty string, so the clear option
// uses a sentinel and only the callback sees the empty id for Uncategorized.
const UNCATEGORIZED_VALUE = "__uncategorized__";

// Same shape as the import remapping options: leaf label carries its full path so
// a 3-level vocabulary stays unambiguous in a flat combobox list.
function flattenCategoryOptions(categories: ApiCategory[], prefix: string[] = []): ComboboxItem[] {
  return categories.flatMap((category) => {
    const path = [...prefix, category.name];
    return [
      { value: category.id, label: path.join(" / ") },
      ...flattenCategoryOptions(category.children ?? [], path),
    ];
  });
}

export function BookmarkDetailContent({
  bookmark,
  onUpdateTags,
  onUpdateCategory,
  onUpdateNotes,
  onPin,
  onUnpin,
  onReadLater,
  onClearReadLater,
  onArchive,
  onMarkRead,
  onMarkUnread,
  relatedBookmarks,
  onSelectRelated,
}: BookmarkDetailContentProps) {
  const [tagInput, setTagInput] = useState("");
  const [editingCategory, setEditingCategory] = useState(false);
  const [categoryInput, setCategoryInput] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({
    queryKey: bookmarkKeys.categories,
    queryFn: async () => {
      const res = await listCategories();
      return res.data as unknown as ApiCategory[];
    },
    staleTime: 30_000,
  });
  const categoryItems = useMemo<ComboboxItem[]>(() => {
    const options = [{ value: UNCATEGORIZED_VALUE, label: "Uncategorized" }, ...flattenCategoryOptions(categoriesQuery.data ?? [])];
    // Keep the current value selectable while the category tree is still loading.
    if (bookmark.category_id && !options.some((item) => item.value === bookmark.category_id)) {
      options.push({ value: bookmark.category_id, label: bookmark.category });
    }
    return options;
  }, [categoriesQuery.data, bookmark.category_id, bookmark.category]);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesInput, setNotesInput] = useState("");
  const [notesRestored, setNotesRestored] = useState(false);
  const notesDraftKey = editDraftKey(bookmark.id, "notes");
  const [hiddenMediaIds, setHiddenMediaIds] = useState<Set<string>>(new Set());
  const [failedPrimaryUrl, setFailedPrimaryUrl] = useState<string | null>(null);
  const [openMetrics, setOpenMetrics] = useState({
    opened_count: bookmark.opened_count,
    last_opened_at: bookmark.last_opened_at,
  });
  const openedLabel = openMetrics.opened_count === 1 ? "Opened 1 time" : `Opened ${openMetrics.opened_count} times`;
  const content = bookmark.content ?? null;
  const extractedMarkdown = content?.markdown?.trim() ?? "";
  const hasExtractedContent = extractedMarkdown.length > 0;
  const hasSourceDetails = Boolean(
    content?.author ||
    content?.published_at ||
    (typeof content?.word_count === "number" && content.word_count > 0) ||
    content?.language ||
    content?.extracted_at
  );
  const media = bookmark.media;
  const visibleMediaUrl = (item: { id: string; url: string } | null): string | null =>
    item && !hiddenMediaIds.has(item.id) && item.url !== failedPrimaryUrl ? item.url : null;
  const primaryImage = resolvePrimaryBookmarkImage({
    pageScreenshot: visibleMediaUrl(media?.page_screenshot ?? null),
    screenshot: visibleMediaUrl(media?.screenshot ?? null),
    title: bookmark.title,
  });
  const faviconMedia = media?.favicon && !hiddenMediaIds.has(media.favicon.id) ? media.favicon : null;
  const hasMedia = Boolean(faviconMedia || primaryImage);

  const formatDateOnly = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : format(date, "MMM d, yyyy");
  };

  const formatDateTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : format(date, "MMM d, yyyy 'at' h:mm a");
  };

  useEffect(() => {
    setOpenMetrics({
      opened_count: bookmark.opened_count,
      last_opened_at: bookmark.last_opened_at,
    });
    setHiddenMediaIds(new Set());
    setFailedPrimaryUrl(null);
  }, [bookmark.id, bookmark.opened_count, bookmark.last_opened_at]);

  // Offer back an unsaved notes edit (crash, accidental close) when this bookmark is shown again.
  useEffect(() => {
    const draft = loadDraft(notesDraftKey, isStringDraft);
    if (draft !== null && draft !== (bookmark.notes ?? "")) {
      setNotesInput(draft);
      setEditingNotes(true);
      setNotesRestored(true);
    } else {
      if (draft !== null) clearDraft(notesDraftKey);
      setEditingNotes(false);
      setNotesRestored(false);
    }
    // Only when the target bookmark changes; later notes updates must not clobber an edit in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesDraftKey]);

  useDraftAutosave(notesDraftKey, notesInput, {
    active: editingNotes,
    isEmpty: (value) => value === (bookmark.notes ?? ""),
  });

  const closeNotesEditor = (discardDraft = true) => {
    if (discardDraft) clearDraft(notesDraftKey);
    setNotesRestored(false);
    setEditingNotes(false);
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && tagInput.trim()) {
      // Same normalisation as the Add dialog: "Web Dev, js" becomes ["web-dev", "js"].
      const parsed = parseTagInput(tagInput);
      if (parsed.length === 0) {
        toast({
          title: "Invalid tag",
          description: "Use letters and digits; spaces and punctuation become hyphens.",
          variant: "destructive",
        });
        return;
      }
      const newTags = parsed.filter((tag) => !bookmark.tags.includes(tag));
      if (newTags.length > 0) {
        onUpdateTags(bookmark.id, [...bookmark.tags, ...newTags]);
      }
      setTagInput("");
    }
  };

  const handleRemoveTag = (tag: string) => {
    onUpdateTags(bookmark.id, bookmark.tags.filter((t) => t !== tag));
  };

  // Tracks the open category editor synchronously: a second selection after Escape
  // in the same tick must not save, and state would still read "editing".
  const categoryEditOpen = useRef(false);
  const openCategoryEditor = () => {
    const currentValue = bookmark.category_id ?? UNCATEGORIZED_VALUE;
    const currentLabel = categoryItems.find((item) => item.value === currentValue)?.label;
    const byName = categoryItems.find((item) => item.value && item.label.split(" / ").pop() === bookmark.category);
    setCategoryInput(currentLabel ? currentValue : (byName?.value ?? UNCATEGORIZED_VALUE));
    categoryEditOpen.current = true;
    setEditingCategory(true);
  };
  const cancelCategoryEdit = () => {
    categoryEditOpen.current = false;
    setEditingCategory(false);
    setCreatingCategory(false);
  };

  // Selecting a known category (or Uncategorized) moves the bookmark immediately.
  // A typed name that is not in the vocabulary opens an explicit create step instead.
  const handleCategoryValueChange = (value: string) => {
    if (!editingCategory || !categoryEditOpen.current) return;
    const next = value === UNCATEGORIZED_VALUE ? "" : value;
    if (next !== "" && !categoryItems.some((item) => item.value === next)) {
      setNewCategoryName(next);
      setCreatingCategory(true);
      return;
    }
    cancelCategoryEdit();
    if (next === (bookmark.category_id ?? "")) return;
    void onUpdateCategory(bookmark.id, next);
  };

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) return;
    try {
      const created = await createCategory(name);
      queryClient.setQueryData<ApiCategory[]>(bookmarkKeys.categories, (current = []) => [
        ...current,
        { ...(created.data as unknown as ApiCategory), children: [] },
      ]);
      toast({
        title: "Category created",
        description: `“${name}” is available. Select it to move this bookmark.`,
      });
      cancelCategoryEdit();
    } catch (error: unknown) {
      toast({
        title: "Could not create category",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const handleNotesSubmit = () => {
    const trimmed = notesInput.trim() || null;
    if (trimmed !== (bookmark.notes?.trim() || null)) {
      // Keep the draft until the save succeeds, so a failed save can be restored.
      const draftKey = notesDraftKey;
      closeNotesEditor(false);
      void Promise.resolve(onUpdateNotes(bookmark.id, trimmed)).then(
        () => clearDraft(draftKey),
        (error: unknown) => {
          toast({
            title: "Could not save note",
            description: `${error instanceof Error ? error.message : "Unknown error"}. Your draft is kept; reopen the note to retry.`,
            variant: "destructive",
          });
        },
      );
      return;
    }
    closeNotesEditor();
  };

  const handleRecordedOpen = (metrics: RecordedOpenMetrics) => {
    setOpenMetrics((current) =>
      metrics.opened_count >= current.opened_count
        ? { opened_count: metrics.opened_count, last_opened_at: metrics.last_opened_at }
        : current
    );
  };

  return (
      <div className="space-y-5 mt-2">

      <div className="flex items-center gap-2">
        {!!bookmark.read_later && (
          <Badge
            variant="outline"
            className="text-xs font-mono border-warning/30 text-warning"
          >
            Later
          </Badge>
        )}
      </div>

      <PipelineRecoveryPanel bookmarkId={bookmark.id} />

      {hasMedia && (
        <div className="space-y-2 pt-2 border-t">
          <div className="flex items-center gap-2">
            <Images className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Media</span>
          </div>
          <div className={faviconMedia ? "grid grid-cols-[auto,1fr] gap-2" : "grid grid-cols-1 gap-2"}>
            {faviconMedia && (
              <div className="flex h-12 w-12 items-center justify-center rounded-md border bg-muted/20">
                <img
                  src={faviconMedia.url}
                  alt=""
                  className="h-7 w-7 rounded-sm object-contain"
                  onError={() => setHiddenMediaIds((ids) => new Set(ids).add(faviconMedia.id))}
                />
              </div>
            )}
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="min-w-0 overflow-hidden rounded-md border bg-muted/20">
                <img
                  src={primaryImage.url}
                  alt={primaryImage.alt}
                  className="aspect-video w-full object-cover"
                  loading="lazy"
                  onError={() => setFailedPrimaryUrl(primaryImage.url)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="group/summary">
        <p className="text-sm text-muted-foreground leading-relaxed">{bookmark.summary}</p>
      </div>

      {hasSourceDetails && content && (
        <div className="space-y-2 pt-2 border-t">
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Source Details</span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {content.author && (
              <div className="min-w-0">
                <dt className="text-muted-foreground">Author</dt>
                <dd className="truncate font-medium text-foreground">{content.author}</dd>
              </div>
            )}
            {content.published_at && (
              <div className="min-w-0">
                <dt className="text-muted-foreground">Published</dt>
                <dd className="truncate font-medium text-foreground">{formatDateOnly(content.published_at)}</dd>
              </div>
            )}
            {typeof content.word_count === "number" && content.word_count > 0 && (
              <div className="min-w-0">
                <dt className="text-muted-foreground">Length</dt>
                <dd className="truncate font-medium text-foreground">{content.word_count.toLocaleString()} words</dd>
              </div>
            )}
            {content.language && (
              <div className="min-w-0">
                <dt className="text-muted-foreground">Language</dt>
                <dd className="truncate font-medium text-foreground">{content.language}</dd>
              </div>
            )}
            {content.extracted_at && (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-muted-foreground">Extracted</dt>
                <dd className="truncate font-medium text-foreground">{formatDateTime(content.extracted_at)}</dd>
              </div>
            )}
          </dl>
        </div>
      )}

      {hasExtractedContent && (
        <div className="space-y-2 pt-2 border-t">
          <div className="flex items-center gap-2">
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Extracted Content</span>
          </div>
          <div className="prose prose-sm dark:prose-invert max-w-none max-h-[28rem] overflow-y-auto rounded-md border bg-muted/20 px-3 py-2 text-sm">
            <ReactMarkdown components={extractedMarkdownComponents}>{extractedMarkdown}</ReactMarkdown>
          </div>
        </div>
      )}


      {/* Personal Notes */}
      <div className="space-y-2 pt-2 border-t">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Notes</span>
          </div>
          {!editingNotes && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              aria-label="Edit note"
              onClick={() => { setNotesInput(bookmark.notes ?? ""); setEditingNotes(true); }}
            >
              <Pencil className="h-3 w-3" />
            </Button>
          )}
        </div>
        {editingNotes ? (
          <div className="space-y-1.5">
            {notesRestored && (
              <p role="status" className="text-xs text-muted-foreground">
                Restored unsaved draft —{" "}
                <button type="button" className="underline" onClick={() => closeNotesEditor()}>Discard</button>
              </p>
            )}
            <Textarea
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Add a personal note… (Markdown supported)"
              className="text-sm leading-relaxed min-h-[80px] font-mono"
              autoFocus
            />
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleNotesSubmit}>
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => closeNotesEditor()}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ) : bookmark.notes ? (
          <div
            className="prose prose-sm dark:prose-invert max-w-none text-sm cursor-pointer hover:bg-muted/40 rounded-md p-1 -mx-1 transition-colors"
            onClick={() => { setNotesInput(bookmark.notes ?? ""); setEditingNotes(true); }}
          >
            <ReactMarkdown components={extractedMarkdownComponents}>{bookmark.notes}</ReactMarkdown>
          </div>
        ) : (
          <button
            type="button"
            className="block text-left text-sm text-muted-foreground/60 italic cursor-pointer hover:text-muted-foreground transition-colors"
            onClick={() => { setNotesInput(""); setEditingNotes(true); }}
          >
            Add a personal note…
          </button>
        )}
      </div>

      {/* Tags */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Tag className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Tags</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {bookmark.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`Remove tag ${tag}`}
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => handleRemoveTag(tag)}
            >
              <Badge
                variant="secondary"
                className="text-xs font-mono cursor-pointer hover:bg-destructive/20 hover:text-destructive transition-colors"
              >
                {tag} ×
              </Badge>
            </button>
          ))}
          <Input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={handleAddTag}
            placeholder="add tag..."
            className="h-6 w-24 text-xs font-mono border-dashed"
          />
        </div>
      </div>

      {/* Category */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Category</span>
        </div>
        {editingCategory ? (
          <div className="space-y-2">
            <Combobox
              value={categoryInput}
              onValueChange={handleCategoryValueChange}
              items={categoryItems}
              ariaLabel="Category name"
              placeholder="Uncategorized"
              searchPlaceholder="Search categories…"
              emptyText="No categories found"
              allowCustom
              customOptionLabel={(query) => `Create new category “${query}”`}
              inlineEditor
              onEscapeKeyDown={cancelCategoryEdit}
              loading={categoriesQuery.isLoading}
              error={categoriesQuery.isError ? "Could not load categories" : null}
              onRetry={() => void categoriesQuery.refetch()}
              className="h-7 w-48 text-xs"
            />
            {creatingCategory && (
              <div className="flex items-center gap-1.5" data-escape-cancels-edit="">
                <Input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleCreateCategory();
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      cancelCategoryEdit();
                    }
                  }}
                  aria-label="New category name"
                  placeholder="New category name"
                  className="h-7 text-xs w-40"
                  autoFocus
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  aria-label="Create category"
                  onClick={() => void handleCreateCategory()}
                >
                  <Check className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  aria-label="Cancel category creation"
                  onClick={cancelCategoryEdit}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            aria-label={`Change category (currently ${bookmark.category})`}
            className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={openCategoryEditor}
          >
            <Badge variant="outline" className="cursor-pointer text-xs">
              {bookmark.category}
            </Badge>
          </button>
        )}
      </div>

      {/* Metadata */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-4 text-xs text-muted-foreground pt-2 border-t min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 group/url">
          <Globe className="h-3 w-3 shrink-0" />
          {isSafeExternalBookmarkUrl(bookmark.url) ? (
            <a
              href={bookmark.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => recordBookmarkOpenExternal(bookmark, handleRecordedOpen)}
              className="hover:text-foreground font-mono truncate"
            >
              {bookmark.url}
            </a>
          ) : (
            <span className="font-mono truncate text-destructive">{bookmark.url}</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Calendar className="h-3 w-3" />
          {formatSafeDate(bookmark.savedAt, "MMM d, yyyy 'at' h:mm a")}
        </div>
        {openMetrics.opened_count > 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <ExternalLink className="h-3 w-3" />
            {openedLabel}
          </div>
        )}
        {openMetrics.last_opened_at && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Clock className="h-3 w-3" />
            Last opened {formatSafeDate(openMetrics.last_opened_at, "MMM d, yyyy 'at' h:mm a")}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(bookmark.url);
            toast({ title: "URL copied" });
          }}
        >
          <Copy className="h-3.5 w-3.5 mr-1.5" />
          Copy URL
        </Button>
        {isSafeExternalBookmarkUrl(bookmark.url) ? (
          <Button variant="outline" size="sm" asChild>
            <a
              href={bookmark.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => recordBookmarkOpenExternal(bookmark, handleRecordedOpen)}
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
              Open
            </a>
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Bookmark URL is not a safe http(s) link"
          >
            <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
            Open
          </Button>
        )}
        {(onPin || onUnpin) && (
          <Button
            variant={bookmark.is_pinned ? "secondary" : "outline"}
            size="sm"
            onClick={() => {
              if (bookmark.is_pinned) {
                onUnpin?.(bookmark.id, {
                  onSuccess: () => toast({ title: "Unpinned" }),
                  onError: () => toast({ title: "Failed to unpin", variant: "destructive" }),
                });
              } else {
                onPin?.(bookmark.id, {
                  onSuccess: () => toast({ title: "Pinned" }),
                  onError: () => toast({ title: "Failed to pin", variant: "destructive" }),
                });
              }
            }}
          >
            {bookmark.is_pinned ? <PinOff className="h-3.5 w-3.5 mr-1.5" /> : <Pin className="h-3.5 w-3.5 mr-1.5" />}
            {bookmark.is_pinned ? "Unpin" : "Pin"}
          </Button>
        )}
        {(onReadLater || onClearReadLater) && (
          <Button
            variant={bookmark.read_later ? "secondary" : "outline"}
            size="sm"
            onClick={() => {
              if (bookmark.read_later) {
                onClearReadLater?.(bookmark.id, {
                  onSuccess: () => toast({ title: "Read later cleared" }),
                  onError: () => toast({ title: "Failed to update", variant: "destructive" }),
                });
              } else {
                onReadLater?.(bookmark.id, {
                  onSuccess: () => toast({ title: "Added to Later" }),
                  onError: () => toast({ title: "Failed to update", variant: "destructive" }),
                });
              }
            }}
          >
            {bookmark.read_later ? <BookmarkX className="h-3.5 w-3.5 mr-1.5" /> : <BookmarkCheck className="h-3.5 w-3.5 mr-1.5" />}
            {bookmark.read_later ? "Remove from Later" : "Add to Later"}
          </Button>
        )}
        {onArchive && !bookmark.is_archived && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onArchive(bookmark.id, {
                onSuccess: () => toast({ title: "Archived", description: "Bookmark moved to archive." }),
                onError: () => toast({ title: "Failed to archive", variant: "destructive" }),
              });
            }}
          >
            <Archive className="h-3.5 w-3.5 mr-1.5" />
            Archive
          </Button>
        )}
        {(onMarkRead || onMarkUnread) && (
          <Button
            variant={bookmark.read_at ? "secondary" : "outline"}
            size="sm"
            onClick={() => {
              if (bookmark.read_at) {
                onMarkUnread?.(bookmark.id, {
                  onSuccess: () => {},
                  onError: () => toast({ title: "Failed to update", variant: "destructive" }),
                });
              } else {
                onMarkRead?.(bookmark.id, {
                  onSuccess: () => toast({ title: "Marked as read" }),
                  onError: () => toast({ title: "Failed to update", variant: "destructive" }),
                });
              }
            }}
          >
            {bookmark.read_at ? <BookDashed className="h-3.5 w-3.5 mr-1.5" /> : <BookOpen className="h-3.5 w-3.5 mr-1.5" />}
            {bookmark.read_at ? "Mark unread" : "Mark read"}
          </Button>
        )}
      </div>

      {/* Related */}
      {relatedBookmarks.length > 0 && (
        <div className="space-y-2 pt-2 border-t">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Related Bookmarks
          </span>
          <div className="space-y-1.5">
            {relatedBookmarks.map((rb) => (
              <div
                key={rb.id}
                role="button"
                tabIndex={0}
                aria-label={`Show details for ${rb.title}`}
                onClick={() => onSelectRelated(rb)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectRelated(rb);
                  }
                }}
                className="flex items-center gap-2 rounded-md p-2 cursor-pointer hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={rb.favicon}
                  alt=""
                  className="h-3.5 w-3.5 rounded-sm"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = "none";
                  }}
                />
                <span className="text-sm truncate">{rb.title}</span>
                <span className="text-[10px] text-muted-foreground font-mono ml-auto shrink-0">
                  {rb.domain}
                </span>
                {rb.opened_count > 0 && (
                  <span className="text-[10px] text-muted-foreground shrink-0">
                    {rb.opened_count}x
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0"
                  title="Open bookmark"
                  onClick={(e) => {
                    e.stopPropagation();
                    openBookmarkExternal(rb);
                  }}
                >
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
