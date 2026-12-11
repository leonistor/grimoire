import { Database } from "bun:sqlite";
import { TagRow, TagStatus } from "./types.js";

// ─── Shapes ───────────────────────────────────────────────────────────────────

export interface ActiveSelection {
  selected: TagRow[];
  /** Requested names with no active tag, in the requested order. */
  rejected: string[];
}

export interface ClassificationRunInput {
  bookmarkId: string;
  model: string;
  promptVersion: string;
  /** Active tag names offered to the model before the call. */
  candidates: string[];
  /** Tag names actually attached to the bookmark. */
  selected: string[];
  /** Names returned by the model but not active at write time. */
  rejected: string[];
  confidence: number | null;
}

export interface BackfillReport {
  total: number;
  kept: number;
  deprecated: number;
  unchanged: number;
  changed: number;
  /** Keep-file names that match no tag. */
  missing: string[];
}

// ─── Repository ───────────────────────────────────────────────────────────────

/**
 * Owns the active tag vocabulary and the immutable classification evidence.
 * Automatic tag paths (enrichment, extraction) go through `selectActive` so
 * they can only attach existing active tags and never create vocabulary.
 */
export class VocabularyRepository {
  constructor(private db: Database) {}

  listActive(): TagRow[] {
    return this.db
      .query<TagRow, []>("SELECT * FROM tags WHERE status = 'active' ORDER BY name")
      .all();
  }

  /**
   * Match requested names against the active vocabulary at call time.
   * Names are matched exactly (tags are stored lower-cased by every writer).
   */
  selectActive(names: string[]): ActiveSelection {
    const unique = [...new Set(names.map(normaliseName).filter((name) => name.length > 0))];
    const find = this.db.query<TagRow, [string]>(
      "SELECT * FROM tags WHERE name = ? AND status = 'active'"
    );

    const selected: TagRow[] = [];
    const rejected: string[] = [];
    for (const name of unique) {
      const row = find.get(name);
      if (row) selected.push(row);
      else rejected.push(name);
    }
    return { selected, rejected };
  }

  attach(bookmarkId: string, tagId: string): void {
    this.db.run(
      "INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)",
      [bookmarkId, tagId]
    );
  }

  /** Append one evidence row. There is deliberately no update or delete path. */
  insertRun(input: ClassificationRunInput): string {
    const id = crypto.randomUUID();
    this.db.run(
      `INSERT INTO vocabulary_classification_runs
         (id, bookmark_id, model, prompt_version, candidates, selected_tags, rejected_tags, confidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.bookmarkId,
        input.model,
        input.promptVersion,
        JSON.stringify(input.candidates),
        JSON.stringify(input.selected),
        JSON.stringify(input.rejected),
        input.confidence,
      ]
    );
    return id;
  }

  /** Compute what a backfill would do without writing. */
  planBackfill(keepNames: string[]): BackfillReport {
    const keep = keepSet(keepNames);
    const tags = this.db.query<TagRow, []>("SELECT * FROM tags").all();
    return buildReport(tags, keep);
  }

  /**
   * Keep the listed tags active and deprecate every other tag.
   * Idempotent; does not delete tags or bookmark associations.
   */
  applyBackfill(keepNames: string[]): BackfillReport {
    const keep = keepSet(keepNames);
    return this.db.transaction(() => {
      const tags = this.db.query<TagRow, []>("SELECT * FROM tags").all();
      const update = this.db.query("UPDATE tags SET status = ? WHERE id = ?");
      for (const tag of tags) {
        const target: TagStatus = keep.has(tag.name) ? "active" : "deprecated";
        if (tag.status !== target) update.run(target, tag.id);
      }
      return buildReport(tags, keep);
    })();
  }

  /** Count bookmark-to-tag links whose tag is deprecated. */
  countDeprecatedAttachments(): number {
    return (
      this.db
        .query<{ count: number }, []>(
          `SELECT COUNT(*) AS count FROM bookmark_tags bt
           JOIN tags t ON t.id = bt.tag_id WHERE t.status = 'deprecated'`
        )
        .get()?.count ?? 0
    );
  }

  /**
   * Detach deprecated tags from bookmarks. Tag rows, their history, and the
   * immutable classification evidence are kept; only the visual link goes.
   */
  detachDeprecatedAttachments(): number {
    return this.db.run(
      `DELETE FROM bookmark_tags WHERE tag_id IN (SELECT id FROM tags WHERE status = 'deprecated')`
    ).changes;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normaliseName(name: string): string {
  return name.toLowerCase().trim();
}

function keepSet(keepNames: string[]): Set<string> {
  return new Set(keepNames.map(normaliseName).filter((name) => name.length > 0));
}

function buildReport(tags: TagRow[], keep: Set<string>): BackfillReport {
  const existing = new Set(tags.map((tag) => tag.name));
  const missing = [...keep].filter((name) => !existing.has(name));
  let kept = 0;
  let changed = 0;
  for (const tag of tags) {
    const target: TagStatus = keep.has(tag.name) ? "active" : "deprecated";
    if (target === "active") kept++;
    if (tag.status !== target) changed++;
  }
  return {
    total: tags.length,
    kept,
    deprecated: tags.length - kept,
    unchanged: tags.length - changed,
    changed,
    missing,
  };
}
