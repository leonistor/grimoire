import { describe, it, expect, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { makeTestDb } from "./helpers/db.js";
import { VocabularyRepository } from "../db/vocabulary-repository.js";

function addTag(db: Database, name: string, status: "active" | "deprecated" = "active"): string {
  const id = crypto.randomUUID();
  db.run("INSERT INTO tags (id, name, status) VALUES (?, ?, ?)", [id, name, status]);
  return id;
}

function insertBookmark(db: Database): string {
  const id = crypto.randomUUID();
  db.run(
    `INSERT INTO bookmarks (id, url, domain, status) VALUES (?, ?, ?, 'extracted')`,
    [id, "https://example.com", "example.com"]
  );
  return id;
}

describe("VocabularyRepository", () => {
  let db: Database;
  let repo: VocabularyRepository;

  beforeEach(() => {
    db = makeTestDb();
    repo = new VocabularyRepository(db);
  });

  describe("selectActive", () => {
    it("returns active matches and rejects deprecated and unknown names", () => {
      addTag(db, "typescript");
      addTag(db, "legacy", "deprecated");

      const result = repo.selectActive(["typescript", "legacy", "invented"]);

      expect(result.selected.map((tag) => tag.name)).toEqual(["typescript"]);
      expect(result.rejected).toEqual(["legacy", "invented"]);
    });

    it("normalises and de-duplicates requested names", () => {
      addTag(db, "web-dev");

      const result = repo.selectActive(["Web-Dev", "web-dev"]);

      expect(result.selected.map((tag) => tag.name)).toEqual(["web-dev"]);
      expect(result.rejected).toEqual([]);
    });
  });

  describe("insertRun", () => {
    it("appends evidence and rejects updates", () => {
      const bookmarkId = insertBookmark(db);

      const id = repo.insertRun({
        bookmarkId,
        model: "test-model",
        promptVersion: "enrichment-tags-v1",
        candidates: ["typescript"],
        selected: ["typescript"],
        rejected: ["invented"],
        confidence: 0.8,
      });

      const row = db
        .query<
          {
            candidates: string;
            selected_tags: string;
            rejected_tags: string;
            confidence: number;
          },
          [string]
        >(
          `SELECT candidates, selected_tags, rejected_tags, confidence
           FROM vocabulary_classification_runs WHERE id = ?`
        )
        .get(id);
      expect(JSON.parse(row?.candidates ?? "[]")).toEqual(["typescript"]);
      expect(JSON.parse(row?.selected_tags ?? "[]")).toEqual(["typescript"]);
      expect(JSON.parse(row?.rejected_tags ?? "[]")).toEqual(["invented"]);
      expect(row?.confidence).toBe(0.8);

      expect(() =>
        db.run("UPDATE vocabulary_classification_runs SET model = 'tampered' WHERE id = ?", [id])
      ).toThrow(/immutable/);
    });
  });

  describe("backfill", () => {
    it("plans without writing", () => {
      addTag(db, "keep-me");
      addTag(db, "stray", "active");

      const report = repo.planBackfill(["keep-me", "missing"]);

      expect(report).toEqual({
        total: 2,
        kept: 1,
        deprecated: 1,
        unchanged: 1,
        changed: 1,
        missing: ["missing"],
      });
      const statuses = db
        .query<{ name: string; status: string }, []>("SELECT name, status FROM tags ORDER BY name")
        .all();
      expect(statuses).toEqual([
        { name: "keep-me", status: "active" },
        { name: "stray", status: "active" },
      ]);
    });

    it("keeps listed tags active and deprecates everything else", () => {
      addTag(db, "keep-me");
      addTag(db, "stray");
      addTag(db, "old", "deprecated");

      const report = repo.applyBackfill(["keep-me"]);

      expect(report.kept).toBe(1);
      expect(report.deprecated).toBe(2);
      expect(report.changed).toBe(1);
      expect(report.missing).toEqual([]);
      const statuses = db
        .query<{ name: string; status: string }, []>("SELECT name, status FROM tags ORDER BY name")
        .all();
      expect(statuses).toEqual([
        { name: "keep-me", status: "active" },
        { name: "old", status: "deprecated" },
        { name: "stray", status: "deprecated" },
      ]);
    });

    it("is idempotent", () => {
      addTag(db, "keep-me");
      addTag(db, "stray");

      repo.applyBackfill(["keep-me"]);
      const second = repo.applyBackfill(["keep-me"]);

      expect(second.changed).toBe(0);
      expect(second.unchanged).toBe(2);
      expect(second.kept).toBe(1);
      expect(second.deprecated).toBe(1);
    });
  });

  describe("prune deprecated attachments", () => {
    it("detaches deprecated links but keeps tags and active links", () => {
      const active = addTag(db, "typescript");
      const deprecated = addTag(db, "old-tool", "deprecated");
      const bookmark = insertBookmark(db);
      repo.attach(bookmark, active);
      repo.attach(bookmark, deprecated);

      expect(repo.countDeprecatedAttachments()).toBe(1);
      expect(repo.detachDeprecatedAttachments()).toBe(1);

      expect(repo.countDeprecatedAttachments()).toBe(0);
      expect(
        db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM tags").get()?.count
      ).toBe(2);
      expect(
        db.query<{ count: number }, [string]>(
          "SELECT COUNT(*) AS count FROM bookmark_tags WHERE bookmark_id = ?"
        ).get(bookmark)?.count
      ).toBe(1);
    });
  });
});
