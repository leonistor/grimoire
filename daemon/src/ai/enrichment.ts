/**
 * LLM enrichment stage.
 *
 * A single chat-completion call returns:
 *   { summary, tags, category, confidence }
 *
 * Results are persisted to bookmark_content.summary, bookmark_tags,
 * and bookmarks.category_id (category upserted by name).
 * Bookmark status is advanced to "ai_enriched".
 *
 * Designed for technical / developer-oriented content.
 */

import { Database } from "bun:sqlite";
import type { LlmConfig, LlmUsage } from "./llm-client.js";
import { ProviderLlmConfig, providerChatCompletion } from "./llm-provider.js";
import { log } from "../logger.js";
import { CategoryRow } from "../db/types.js";
import { VocabularyRepository } from "../db/vocabulary-repository.js";

// ─── Prompt ───────────────────────────────────────────────────────────────────

const PROMPT_VERSION = "enrichment-v3";

const SYSTEM_PROMPT = `You summarise saved technical pages for a developer deciding what a link is worth keeping.
Given the title and content of a saved webpage, return a JSON object with:
  "summary"    — 1-5 sentences naming the features, knowledge or assets at this URL and why a developer would save it; lead with concrete nouns, never with "this page is"
  "tags"       — array of 3-6 tags chosen ONLY from the active vocabulary in the user message
  "category"   — single category name from: ["Article", "Tutorial", "Documentation", "Tool", "Library", "Video", "Discussion", "News", "Other"]
  "confidence" — float 0.0-1.0 reflecting how confident you are in the tags and category

Rules:
- Respond ONLY with valid JSON — no markdown, no preamble.
- Every tag must be copied exactly from the active vocabulary list; never invent, translate or reformat a tag.
- When fewer than three listed tags fit, return the closest ones rather than inventing a name.
- Never comment on the extraction process, missing content, or uncertainty about the source. Do not write "only the title was captured", "saved content is empty", "page body was empty", "inferred from the title", "judging by the title", or "should be checked on the live page". State only what the available content supports; when only a title exists, give its concrete claim in one sentence without commentary.
- If content is empty or too short to classify, use category "Other" and confidence 0.1.`;

function buildUserMessage(title: string, content: string, activeVocabulary: string[]): string {
  // Truncate content to ~4000 chars to stay well within token limits for all models.
  const truncated = content.length > 4000 ? content.slice(0, 4000) + "\n…[truncated]" : content;
  const vocabulary =
    activeVocabulary.length > 0
      ? activeVocabulary.join(", ")
      : "(none — return an empty tags array)";
  return `Active vocabulary (choose tags only from this list): ${vocabulary}\n\nTitle: ${title}\n\nContent:\n${truncated}`;
}

// ─── Response shape ───────────────────────────────────────────────────────────

interface EnrichmentResponse {
  summary: string;
  tags: string[];
  category: string;
  confidence: number;
}

const VALID_CATEGORIES = new Set([
  "Article", "Tutorial", "Documentation", "Tool",
  "Library", "Video", "Discussion", "News", "Other",
]);

// Provider output sometimes adds a caveat about thin extraction. That belongs
// in diagnostics, not in the summary the owner reads, so strip it here.
const SUMMARY_DISCLAIMER =
  /(only the title|saved content is empty|page body was empty|inferred from (it|the title)|judging by the title|should be checked on the live page|can't be confirmed|may not reflect the actual)/i;

function stripSummaryDisclaimers(summary: string): string {
  const sentences = summary.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((sentence) => !SUMMARY_DISCLAIMER.test(sentence));
  return (kept.length > 0 ? kept.join(" ") : summary.replace(SUMMARY_DISCLAIMER, "").trim()).trim();
}

function parseResponse(raw: string): EnrichmentResponse | null {
  let parsed: unknown;
  try {
    // Strip potential markdown code fences that some models add despite instructions
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const p = parsed as Record<string, unknown>;

  // Do not turn a provider-side empty or partial object into successful
  // enrichment by filling in defaults. Every field in the prompt is required;
  // otherwise a 200 response such as `{}` would be persisted as an empty
  // summary, no tags, and the default "Other" category.
  if (
    !Object.prototype.hasOwnProperty.call(p, "summary") ||
    !Object.prototype.hasOwnProperty.call(p, "tags") ||
    !Object.prototype.hasOwnProperty.call(p, "category") ||
    !Object.prototype.hasOwnProperty.call(p, "confidence")
  ) {
    return null;
  }

  if (
    typeof p.summary !== "string" ||
    !Array.isArray(p.tags) ||
    typeof p.category !== "string" ||
    typeof p.confidence !== "number" ||
    !Number.isFinite(p.confidence)
  ) {
    return null;
  }

  const summary = stripSummaryDisclaimers(p.summary.trim());
  if (!summary) return null;
  const confidence = Math.max(0, Math.min(1, p.confidence));

  const rawTags = p.tags;
  const tags = rawTags
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.toLowerCase().trim().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, ""))
    .filter((t) => t.length > 0 && t.length <= 64)
    .slice(0, 10);

  const rawCategory = typeof p.category === "string" ? p.category.trim() : "Other";
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "Other";

  return { summary, tags, category, confidence };
}

function validateResponse(raw: string): string | null {
  return parseResponse(raw)
    ? null
    : "LLM returned incomplete or invalid enrichment response";
}

// ─── DB helpers ───────────────────────────────────────────────────────────────

function upsertCategory(db: Database, name: string): string {
  // INSERT OR IGNORE is universally supported; the fallback SELECT handles
  // the case where the row already existed (no-op insert returns nothing).
  // The UNIQUE index on categories(name, COALESCE(parent_id, '')) ensures
  // the SELECT will always find exactly one root-level row with this name.
  db.run(`INSERT OR IGNORE INTO categories (name) VALUES (?)`, [name]);
  const row = db
    .query<CategoryRow, [string]>(
      `SELECT * FROM categories WHERE name = ? AND parent_id IS NULL`
    )
    .get(name);
  if (!row) throw new Error(`Failed to upsert category: ${name}`);
  return row.id;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export interface EnrichInput {
  bookmarkId: string;
  title: string;
  /** Markdown content from the extraction stage (may be empty). */
  content: string;
}

export interface EnrichOptions {
  preserveCategory?: boolean;
  preserveTags?: boolean;
  /**
   * When true, do not overwrite a non-blank bookmarks.description (used after
   * legacy migrate / import with preserveExistingContent).
   */
  preserveDescription?: boolean;
  /** Receives billable usage for the successful enrichment call, if any. */
  onUsage?: (usage: LlmUsage) => void;
}

/**
 * Run the LLM enrichment stage and persist results.
 * Throws if the LLM call ultimately fails (after retries inside llm-client).
 */
export async function enrichBookmark(
  db: Database,
  config: ProviderLlmConfig | LlmConfig,
  input: EnrichInput,
  options: EnrichOptions = {}
): Promise<void> {
  const { bookmarkId, title, content } = input;

  const vocabularyRepo = new VocabularyRepository(db);
  const activeTags = vocabularyRepo.listActive();

  const rawResponse = await providerChatCompletion(
    config,
    [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: buildUserMessage(
          title,
          content,
          activeTags.map((tag) => tag.name)
        ),
      },
    ],
    {
      jsonMode: true,
      // A cap, not a target: reasoning models count their thinking against it.
      maxTokens: 4096,
      validateContent: validateResponse,
      onUsage: options.onUsage,
    }
  );

  const result = parseResponse(rawResponse);
  if (!result) {
    throw new Error(`LLM returned unparseable response: ${rawResponse.slice(0, 200)}`);
  }

  log.info("LLM enrichment parsed", {
    bookmarkId,
    category: result.category,
    tagCount: result.tags.length,
    confidence: result.confidence,
  });

  const existingFields = db
    .query<{ category_id: string | null; tag_count: number; description: string | null }, [string]>(
      `SELECT b.category_id,
              b.description,
              (SELECT COUNT(*) FROM bookmark_tags bt WHERE bt.bookmark_id = b.id) AS tag_count
       FROM bookmarks b
       WHERE b.id = ?`
    )
    .get(bookmarkId);
  const shouldWriteCategory = !options.preserveCategory || !existingFields?.category_id;
  const shouldWriteTags = !options.preserveTags || (existingFields?.tag_count ?? 0) === 0;
  const shouldWriteDescription =
    !options.preserveDescription || !(existingFields?.description?.trim());

  // Persist atomically
  db.transaction(() => {
    // Summary → bookmark_content (full summary for search/detail view)
    // Also denormalize a short excerpt into bookmarks.description so the list
    // API can surface it without an extra JOIN (description is the fast-path
    // field shown in bookmark cards).
    if (result.summary) {
      db.run(
        `INSERT INTO bookmark_content (bookmark_id, summary)
         VALUES (?, ?)
         ON CONFLICT(bookmark_id) DO UPDATE SET summary = excluded.summary`,
        [bookmarkId, result.summary]
      );
      if (shouldWriteDescription) {
        // Truncate to 300 chars for the description quick-access field
        const descriptionExcerpt = result.summary.slice(0, 300);
        db.run("UPDATE bookmarks SET description = ? WHERE id = ?", [
          descriptionExcerpt,
          bookmarkId,
        ]);
      }
    }

    // Category
    if (result.category && shouldWriteCategory) {
      const categoryId = upsertCategory(db, result.category);
      db.run("UPDATE bookmarks SET category_id = ? WHERE id = ?", [categoryId, bookmarkId]);
    }

    // Tags — classify against the active vocabulary. Only names that are
    // active at write time are attached; everything else is evidence-only.
    if (shouldWriteTags) {
      const { selected, rejected } = vocabularyRepo.selectActive(result.tags);
      if (selected.length < 3) {
        log.warn("LLM enrichment attached fewer than 3 active tags", {
          bookmarkId,
          selected: selected.length,
          vocabularySize: activeTags.length,
        });
      }
      for (const tag of selected) {
        vocabularyRepo.attach(bookmarkId, tag.id);
      }
      vocabularyRepo.insertRun({
        bookmarkId,
        model: config.model,
        promptVersion: PROMPT_VERSION,
        candidates: activeTags.map((tag) => tag.name),
        selected: selected.map((tag) => tag.name),
        rejected,
        confidence: result.confidence,
      });
    }

    // Advance status
    db.run("UPDATE bookmarks SET status = 'ai_enriched' WHERE id = ?", [bookmarkId]);
  })();
}
