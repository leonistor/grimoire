/**
 * Unit tests for the AI enrichment stage (ai/enrichment.ts).
 *
 * The LLM HTTP call is mocked via globalThis.fetch — no real network traffic.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { Database } from "bun:sqlite";
import { enrichBookmark } from "../../ai/enrichment.js";
import type { LlmUsage } from "../../ai/llm-client.js";
import { makeTestDb } from "../helpers/db.js";
import { mockFetch } from "../helpers/fetch.js";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const LLM_CONFIG = {
  baseUrl: "https://api.example.com/v1",
  apiKey: "test-key",
  model: "test-model",
};

function makeLlmResponse(body: string): Response {
  const payload = JSON.stringify({
    choices: [{ message: { content: body } }],
  });
  return new Response(payload, {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function insertBookmark(db: Database): string {
  const id = crypto.randomUUID();
  db.run(
    `INSERT INTO bookmarks (id, url, domain, status) VALUES (?, ?, ?, 'extracted')`,
    [id, "https://example.com", "example.com"]
  );
  return id;
}

function addTag(db: Database, name: string, status: "active" | "deprecated" = "active"): void {
  db.run("INSERT INTO tags (id, name, status) VALUES (?, ?, ?)", [
    crypto.randomUUID(),
    name,
    status,
  ]);
}

function attachedTagNames(db: Database, bookmarkId: string): string[] {
  return db
    .query<{ name: string }, [string]>(
      `SELECT t.name FROM tags t JOIN bookmark_tags bt ON bt.tag_id = t.id
       WHERE bt.bookmark_id = ? ORDER BY t.name`
    )
    .all(bookmarkId)
    .map((row) => row.name);
}

interface RunRow {
  model: string;
  prompt_version: string;
  candidates: string;
  selected_tags: string;
  rejected_tags: string;
  confidence: number | null;
}

function classificationRuns(db: Database, bookmarkId: string): RunRow[] {
  return db
    .query<RunRow, [string]>(
      `SELECT model, prompt_version, candidates, selected_tags, rejected_tags, confidence
       FROM vocabulary_classification_runs WHERE bookmark_id = ?
       ORDER BY created_at, rowid`
    )
    .all(bookmarkId);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("enrichBookmark", () => {
  let db: Database;
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    db = makeTestDb();
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // ── Happy path ──────────────────────────────────────────────────────────

  it("forwards provider usage for cost metering", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");
    const payload = JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: "A short summary about TypeScript.",
              tags: ["typescript"],
              category: "Article",
              confidence: 0.8,
            }),
          },
        },
      ],
      id: "gen-1",
      provider: "Example Provider",
      usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140, cost: 0.00002 },
    });
    globalThis.fetch = mockFetch(
      async () => new Response(payload, { status: 200, headers: { "content-type": "application/json" } })
    );

    const seen: LlmUsage[] = [];
    await enrichBookmark(
      db,
      LLM_CONFIG,
      { bookmarkId, title: "TypeScript Tips", content: "Some content." },
      { onUsage: (usage) => seen.push(usage) }
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      promptTokens: 100,
      completionTokens: 40,
      totalTokens: 140,
      cost: 0.00002,
      generationId: "gen-1",
      provider: "Example Provider",
    });
  });

  it("parses valid LLM JSON and persists summary, tags, category", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");
    addTag(db, "web-dev");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "A great article about TypeScript.",
          tags: ["typescript", "web-dev"],
          category: "Article",
          confidence: 0.9,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "TypeScript Tips",
      content: "Some content about TypeScript.",
    });

    // Status should be advanced
    const bm = db.query<{ status: string }, [string]>(
      "SELECT status FROM bookmarks WHERE id = ?"
    ).get(bookmarkId);
    expect(bm?.status).toBe("ai_enriched");

    // Summary should be stored in bookmark_content
    const content = db.query<{ summary: string }, [string]>(
      "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
    ).get(bookmarkId);
    expect(content?.summary).toBe("A great article about TypeScript.");

    // Only active vocabulary tags should be linked
    expect(attachedTagNames(db, bookmarkId)).toEqual(["typescript", "web-dev"]);

    const runs = classificationRuns(db, bookmarkId);
    expect(runs).toHaveLength(1);
    expect(runs[0].model).toBe("test-model");
    expect(runs[0].prompt_version).toBe("enrichment-v3");
    expect(JSON.parse(runs[0].candidates)).toEqual(["typescript", "web-dev"]);
    expect(JSON.parse(runs[0].selected_tags)).toEqual(["typescript", "web-dev"]);
    expect(JSON.parse(runs[0].rejected_tags)).toEqual([]);
    expect(runs[0].confidence).toBe(0.9);

    // Category should be linked
    const cat = db.query<{ name: string }, [string]>(
      `SELECT c.name FROM categories c JOIN bookmarks b ON b.category_id = c.id WHERE b.id = ?`
    ).get(bookmarkId);
    expect(cat?.name).toBe("Article");
  });

  it("strips provider caveats about thin extraction from the stored summary", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Cherry Studio is a desktop AI workstation. Only the title was captured, so the features are inferred from it and should be checked on the live page.",
          tags: ["typescript"],
          category: "Tool",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Cherry Studio",
      content: "",
    });

    const content = db.query<{ summary: string }, [string]>(
      "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
    ).get(bookmarkId);
    expect(content?.summary).toBe("Cherry Studio is a desktop AI workstation.");
    expect(content?.summary.toLowerCase()).not.toContain("title was captured");
  });

  it("sanitises tags to lowercase hyphenated format", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");
    addTag(db, "web-dev");
    addTag(db, "node-js");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Summary.",
          tags: ["TypeScript!", "Web Dev", "node.js"],
          category: "Tutorial",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    const tagNames = attachedTagNames(db, bookmarkId);
    expect(tagNames).toEqual(["node-js", "typescript", "web-dev"]);
    // All tags should be lowercase and contain only letters/digits/hyphens
    for (const name of tagNames) {
      expect(name).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("drops invented tags and records them as rejected evidence", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Summary.",
          tags: ["typescript", "invented"],
          category: "Article",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    expect(attachedTagNames(db, bookmarkId)).toEqual(["typescript"]);
    const invented = db.query("SELECT id FROM tags WHERE name = 'invented'").get();
    expect(invented).toBeNull();

    const runs = classificationRuns(db, bookmarkId);
    expect(runs).toHaveLength(1);
    expect(JSON.parse(runs[0].selected_tags)).toEqual(["typescript"]);
    expect(JSON.parse(runs[0].rejected_tags)).toEqual(["invented"]);
  });

  it("does not attach deprecated tags", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "legacy", "deprecated");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Summary.",
          tags: ["legacy"],
          category: "Article",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    expect(attachedTagNames(db, bookmarkId)).toEqual([]);
    const runs = classificationRuns(db, bookmarkId);
    expect(JSON.parse(runs[0].selected_tags)).toEqual([]);
    expect(JSON.parse(runs[0].rejected_tags)).toEqual(["legacy"]);
  });

  it("attaches no tags when the active vocabulary is empty", async () => {
    const bookmarkId = insertBookmark(db);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Summary.",
          tags: ["anything"],
          category: "Article",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    expect(attachedTagNames(db, bookmarkId)).toEqual([]);
    const tagCount = db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM tags").get();
    expect(tagCount?.count).toBe(0);
    const runs = classificationRuns(db, bookmarkId);
    expect(JSON.parse(runs[0].candidates)).toEqual([]);
    expect(JSON.parse(runs[0].rejected_tags)).toEqual(["anything"]);
  });

  it("appends a new evidence row on a re-run without rewriting the first", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "typescript");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Summary.",
          tags: ["typescript"],
          category: "Article",
          confidence: 0.8,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });
    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    const runs = classificationRuns(db, bookmarkId);
    expect(runs).toHaveLength(2);
    expect(runs.map((run) => JSON.parse(run.selected_tags))).toEqual([
      ["typescript"],
      ["typescript"],
    ]);
  });

  it("uses 'Other' category for unknown category strings", async () => {
    const bookmarkId = insertBookmark(db);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "S.",
          tags: [],
          category: "CompletelyUnknownCategory",
          confidence: 0.1,
        })
      ));

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    const cat = db.query<{ name: string }, [string]>(
      `SELECT c.name FROM categories c JOIN bookmarks b ON b.category_id = c.id WHERE b.id = ?`
    ).get(bookmarkId);
    expect(cat?.name).toBe("Other");
  });

  // ── Invalid JSON from LLM ───────────────────────────────────────────────

  it("throws when LLM returns invalid JSON", async () => {
    const bookmarkId = insertBookmark(db);

    const invalidResponse = "not json at all }{";
    globalThis.fetch = mockFetch(async () => makeLlmResponse(invalidResponse));

    const error = await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    }).then(
      () => undefined,
      (err: unknown) => err
    );

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe("LLM returned incomplete or invalid enrichment response");
    expect(message).not.toContain(invalidResponse);
  });

  it("throws when LLM returns markdown-fenced invalid JSON", async () => {
    const bookmarkId = insertBookmark(db);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse("```json\nnot valid json\n```")
    );

    await expect(
      enrichBookmark(db, LLM_CONFIG, {
        bookmarkId,
        title: "Title",
        content: "Content",
      })
    ).rejects.toThrow();
  });

  it("strips markdown code fences and parses valid JSON", async () => {
    const bookmarkId = insertBookmark(db);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        "```json\n" +
          JSON.stringify({
            summary: "Fenced summary.",
            tags: ["foo"],
            category: "Article",
            confidence: 0.7,
          }) +
          "\n```"
      ));

    await expect(
      enrichBookmark(db, LLM_CONFIG, {
        bookmarkId,
        title: "Title",
        content: "Content",
      })
    ).resolves.toBeUndefined();

    const content = db.query<{ summary: string }, [string]>(
      "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
    ).get(bookmarkId);
    expect(content?.summary).toBe("Fenced summary.");
  });

  it("retries a provider's empty JSON object before persisting enrichment", async () => {
    const bookmarkId = insertBookmark(db);
    let calls = 0;

    globalThis.fetch = mockFetch(async () => {
      calls++;
      return calls === 1
        ? makeLlmResponse("{}")
        : makeLlmResponse(
            JSON.stringify({
              summary: "A recovered summary.",
              tags: ["recovered"],
              category: "Article",
              confidence: 0.8,
            })
          );
    });

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    expect(calls).toBe(2);
    const content = db
      .query<{ summary: string | null }, [string]>(
        "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
      )
      .get(bookmarkId);
    expect(content?.summary).toBe("A recovered summary.");
  });

  it("retries a provider's malformed JSON before persisting enrichment", async () => {
    const bookmarkId = insertBookmark(db);
    let calls = 0;

    globalThis.fetch = mockFetch(async () => {
      calls++;
      return calls === 1
        ? makeLlmResponse('{")} { ":") { "}')
        : makeLlmResponse(
            JSON.stringify({
              summary: "Another recovered summary.",
              tags: ["recovered"],
              category: "Tutorial",
              confidence: 0.8,
            })
          );
    });

    await enrichBookmark(db, LLM_CONFIG, {
      bookmarkId,
      title: "Title",
      content: "Content",
    });

    expect(calls).toBe(2);
    const content = db
      .query<{ summary: string | null }, [string]>(
        "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
      )
      .get(bookmarkId);
    expect(content?.summary).toBe("Another recovered summary.");
  });

  it("can refresh summary while preserving existing category and tags", async () => {
    const bookmarkId = insertBookmark(db);
    db.run("INSERT INTO categories (id, name) VALUES ('manual-category', 'Manual')");
    db.run("UPDATE bookmarks SET category_id = 'manual-category' WHERE id = ?", [bookmarkId]);
    db.run("INSERT INTO tags (id, name) VALUES ('manual-tag', 'manual')");
    db.run("INSERT INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, 'manual-tag')", [bookmarkId]);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Updated summary.",
          tags: ["ai-generated"],
          category: "Article",
          confidence: 0.9,
        })
      ));

    await enrichBookmark(
      db,
      LLM_CONFIG,
      {
        bookmarkId,
        title: "Title",
        content: "Content",
      },
      { preserveCategory: true, preserveTags: true }
    );

    const content = db.query<{ summary: string }, [string]>(
      "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
    ).get(bookmarkId);
    expect(content?.summary).toBe("Updated summary.");

    const category = db.query<{ name: string }, [string]>(
      `SELECT c.name FROM categories c JOIN bookmarks b ON b.category_id = c.id WHERE b.id = ?`
    ).get(bookmarkId);
    expect(category?.name).toBe("Manual");

    const tags = db.query<{ name: string }, [string]>(
      `SELECT t.name FROM tags t JOIN bookmark_tags bt ON bt.tag_id = t.id WHERE bt.bookmark_id = ? ORDER BY t.name`
    ).all(bookmarkId);
    expect(tags.map((t) => t.name)).toEqual(["manual"]);
  });

  it("can fill missing category and tags while preserving existing fields", async () => {
    const bookmarkId = insertBookmark(db);
    addTag(db, "ai-generated");

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "Updated summary.",
          tags: ["ai-generated"],
          category: "Article",
          confidence: 0.9,
        })
      ));

    await enrichBookmark(
      db,
      LLM_CONFIG,
      {
        bookmarkId,
        title: "Title",
        content: "Content",
      },
      { preserveCategory: true, preserveTags: true }
    );

    const category = db.query<{ name: string }, [string]>(
      `SELECT c.name FROM categories c JOIN bookmarks b ON b.category_id = c.id WHERE b.id = ?`
    ).get(bookmarkId);
    expect(category?.name).toBe("Article");

    const tags = db.query<{ name: string }, [string]>(
      `SELECT t.name FROM tags t JOIN bookmark_tags bt ON bt.tag_id = t.id WHERE bt.bookmark_id = ?`
    ).all(bookmarkId);
    expect(tags.map((t) => t.name)).toEqual(["ai-generated"]);
  });

  it("preserves non-blank description when preserveDescription is set", async () => {
    const bookmarkId = insertBookmark(db);
    db.run("UPDATE bookmarks SET description = ? WHERE id = ?", [
      "Migrated legacy description",
      bookmarkId,
    ]);

    globalThis.fetch = mockFetch(async () =>
      makeLlmResponse(
        JSON.stringify({
          summary: "LLM summary that must not clobber description.",
          tags: ["ai"],
          category: "Article",
          confidence: 0.9,
        })
      ));

    await enrichBookmark(
      db,
      LLM_CONFIG,
      { bookmarkId, title: "Title", content: "Content" },
      { preserveDescription: true }
    );

    const bm = db
      .query<{ description: string | null }, [string]>(
        "SELECT description FROM bookmarks WHERE id = ?"
      )
      .get(bookmarkId);
    expect(bm?.description).toBe("Migrated legacy description");

    const content = db
      .query<{ summary: string | null }, [string]>(
        "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
      )
      .get(bookmarkId);
    expect(content?.summary).toBe("LLM summary that must not clobber description.");
  });

  // ── HTTP error from LLM ─────────────────────────────────────────────────

  it("throws on LLM HTTP 400 (non-retryable) error", async () => {
    const bookmarkId = insertBookmark(db);

    // HTTP 400 is non-retryable in llm-client, so it fails fast.
    globalThis.fetch = mockFetch(async () =>
      new Response("Bad Request", { status: 400 })
    );

    await expect(
      enrichBookmark(db, LLM_CONFIG, {
        bookmarkId,
        title: "Title",
        content: "Content",
      })
    ).rejects.toThrow("HTTP 400");
  });

  it("throws on LLM HTTP 401 auth error", async () => {
    const bookmarkId = insertBookmark(db);

    globalThis.fetch = mockFetch(async () =>
      new Response("Unauthorized", { status: 401 })
    );

    await expect(
      enrichBookmark(db, LLM_CONFIG, {
        bookmarkId,
        title: "Title",
        content: "Content",
      })
    ).rejects.toThrow();
  });
});
