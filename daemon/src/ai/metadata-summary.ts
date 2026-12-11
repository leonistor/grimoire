import type { Database } from "bun:sqlite";

/**
 * Metadata that is specific enough to use as the summary without an LLM call.
 * Short, boilerplate or title-only text fails the gate; the pipeline then
 * falls back to the normal AI enrichment path.
 */
const BOILERPLATE =
  /(welcome to|just a moment|enable javascript|enable cookies|subscribe to our newsletter|all rights reserved)/i;

export function isUsableMetadataDescription(
  description: string | null | undefined,
  title: string | null | undefined
): description is string {
  if (!description) return false;
  const text = description.trim();
  if (text.length < 60 || text.split(/\s+/).filter(Boolean).length < 8) return false;
  if (BOILERPLATE.test(text)) return false;
  if (title && text.toLowerCase() === title.trim().toLowerCase()) return false;
  return true;
}

/** Persist the source description as the summary; no provider call was made. */
export function persistMetadataSummary(
  db: Database,
  bookmarkId: string,
  description: string,
  options: { preserveDescription?: boolean } = {}
): void {
  db.transaction(() => {
    db.run(
      `INSERT INTO bookmark_content (bookmark_id, summary)
       VALUES (?, ?)
       ON CONFLICT(bookmark_id) DO UPDATE SET summary = excluded.summary`,
      [bookmarkId, description]
    );
    if (!options.preserveDescription) {
      db.run("UPDATE bookmarks SET description = ? WHERE id = ?", [
        description.slice(0, 300),
        bookmarkId,
      ]);
    }
  })();
}
