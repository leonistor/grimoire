import { describe, expect, it } from "bun:test";
import { parseMarkdownBookmarks } from "../import/markdown-parser.js";

describe("Markdown / plain-text bookmark parser", () => {
  it("parses links, bare domains and list items into Netscape-shaped rows", () => {
    const parsed = parseMarkdownBookmarks(`# Research
[Bun](https://bun.sh/docs)
example.com/plain
- https://example.org/list
## Nested
[Bad](notaurl)
http://127.0.0.1/admin
`);

    expect(parsed.bookmarks).toHaveLength(3);
    expect(parsed.skipped).toHaveLength(2);
    expect(parsed.folders.map((folder) => folder.path)).toEqual([
      ["Research"],
      ["Research", "Nested"],
    ]);

    expect(parsed.bookmarks[0]).toMatchObject({
      index: 0,
      url: "https://bun.sh/docs",
      title: "Bun",
      addDate: null,
      tags: [],
      notes: null,
      folders: ["Research"],
    });
    expect(parsed.bookmarks[1]).toMatchObject({
      index: 1,
      url: "https://example.com/plain",
      title: "example.com/plain",
      folders: ["Research"],
    });
    expect(parsed.bookmarks[2]).toMatchObject({
      index: 2,
      url: "https://example.org/list",
      folders: ["Research"],
    });

    expect(parsed.skipped.map((row) => row.reason)).toEqual(["invalid_url", "private_url"]);
    expect(parsed.skipped[0]).toMatchObject({
      index: 3,
      url: "notaurl",
      title: "Bad",
      folders: ["Research", "Nested"],
    });
    expect(parsed.warnings).toHaveLength(2);
  });

  it("uses heading levels and HD hints as nested folder hints", () => {
    const parsed = parseMarkdownBookmarks(`HD: Dev\r\n## Runtime\r\nhttps://bun.sh\r\n# Ops\r\nhttps://example.com/ops`);

    expect(parsed.folders.map((folder) => folder.path)).toEqual([
      ["Dev"],
      ["Dev", "Runtime"],
      ["Ops"],
    ]);
    expect(parsed.bookmarks.map((row) => row.folders)).toEqual([
      ["Dev", "Runtime"],
      ["Ops"],
    ]);
  });

  it("normalises bare domains in markdown links and handles CRLF line endings", () => {
    const parsed = parseMarkdownBookmarks(
      "[MDN](developer.mozilla.org/en-US/docs)\r\nnodejs.org:8080/path?x=1\r\n"
    );

    expect(parsed.bookmarks.map((row) => row.url)).toEqual([
      "https://developer.mozilla.org/en-US/docs",
      "https://nodejs.org:8080/path?x=1",
    ]);
    expect(parsed.bookmarks[0]?.title).toBe("MDN");
    expect(parsed.skipped).toHaveLength(0);
    expect(parsed.warnings).toHaveLength(0);
  });
});
