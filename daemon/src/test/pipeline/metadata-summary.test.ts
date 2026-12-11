import { describe, expect, it } from "bun:test";
import { isUsableMetadataDescription, persistMetadataSummary } from "../../ai/metadata-summary.js";
import { makeTestDb } from "../helpers/db.js";

const GOOD =
  "An open-source desktop AI workstation for working with multiple LLM providers, with local model support and a built-in chat interface.";

describe("metadata summary gate", () => {
  it("accepts a specific source description", () => {
    expect(isUsableMetadataDescription(GOOD, "Cherry Studio")).toBe(true);
  });

  it("rejects short, boilerplate, title-only and missing text", () => {
    expect(isUsableMetadataDescription("A tool", "A tool")).toBe(false);
    expect(isUsableMetadataDescription("Welcome to our website. All rights reserved here.", null)).toBe(false);
    expect(isUsableMetadataDescription(GOOD, GOOD)).toBe(false);
    expect(isUsableMetadataDescription(null, "Title")).toBe(false);
  });

  it("persists the source text without a provider call", () => {
    const db = makeTestDb();
    const id = "metadata-summary-bookmark";
    db.run(
      "INSERT INTO bookmarks (id, url, domain, status) VALUES (?, ?, ?, 'extracted')",
      [id, "https://example.com/tool", "example.com"]
    );

    persistMetadataSummary(db, id, GOOD);

    expect(
      db.query<{ summary: string }, [string]>(
        "SELECT summary FROM bookmark_content WHERE bookmark_id = ?"
      ).get(id)?.summary
    ).toBe(GOOD);
    expect(
      db.query<{ description: string }, [string]>(
        "SELECT description FROM bookmarks WHERE id = ?"
      ).get(id)?.description
    ).toBe(GOOD.slice(0, 300));
  });
});
