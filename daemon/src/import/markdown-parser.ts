/**
 * Plain-text / Markdown bookmark list parser.
 *
 * Accepts, one entry per line:
 *   https://example.com/a               full URL
 *   example.com/a                       bare domain (imported as https://)
 *   [MDN](https://developer.mozilla.org)  Markdown link
 *   # Category / ## Subcategory         optional folder hints
 *   HD: Category                        plain-text heading hint
 *
 * The result uses the same ParseResult shape as the Netscape parser so the
 * preview, duplicate policies and progress paths need no format-specific code.
 */

import { parsePublicHttpUrl, type PublicUrlRejectReason } from "../lib/public-url.js";
import type {
  ParsedBookmark,
  ParsedFolder,
  ParsedSkippedBookmark,
  ParsedSkippedBookmarkReason,
  ParseResult,
} from "./netscape-parser.js";

// Source strings so each line gets a fresh RegExp (no shared lastIndex).
const MARKDOWN_LINK_SRC = /\[([^\]\n]+)\]\(\s*<?([^\s)>]+)>?[^)]*\)/g.source;
const BARE_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:\/\S*)?$/i;
const ATX_HEADING = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/;
const HD_HEADING = /^\s*(?:HD|H([1-6]))\s*:?\s+(.+?)\s*$/i;

interface Heading {
  level: number;
  name: string;
}

interface Candidate {
  url: string;
  title: string;
}

function headingForLine(line: string): Heading | null {
  const atx = ATX_HEADING.exec(line);
  if (atx) return { level: atx[1]!.length, name: atx[2]!.trim() };

  const hd = HD_HEADING.exec(line);
  if (hd) return { level: hd[1] ? Number(hd[1]) : 1, name: hd[2]!.trim() };

  return null;
}

function normaliseCandidate(raw: string): string {
  const trimmed = raw.trim().replace(/^<+/, "").replace(/>+$/, "");
  return BARE_DOMAIN.test(trimmed) ? `https://${trimmed}` : trimmed;
}

function candidatesForLine(line: string): Candidate[] {
  const content = line.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, "");
  if (!content) return [];

  const links: Candidate[] = [];
  for (const match of content.matchAll(new RegExp(MARKDOWN_LINK_SRC, "g"))) {
    links.push({ title: match[1]!.trim(), url: normaliseCandidate(match[2]!) });
  }
  if (links.length > 0) return links;

  return [{ title: content, url: normaliseCandidate(content) }];
}

function skipReason(reason: PublicUrlRejectReason): ParsedSkippedBookmarkReason {
  switch (reason) {
    case "protocol":
      return "non_http_url";
    case "private":
      return "private_url";
    case "credentials":
      return "credential_url";
    default:
      return "invalid_url";
  }
}

function skipMessage(reason: PublicUrlRejectReason, url: string, lineNumber: number): string {
  switch (reason) {
    case "protocol":
      return `Skipped non-http(s) URL on line ${lineNumber}: ${url.slice(0, 80)}`;
    case "private":
      return `Skipped private/internal URL on line ${lineNumber}: ${url.slice(0, 80)}`;
    case "credentials":
      return `Skipped URL with embedded credentials on line ${lineNumber}`;
    default:
      return `Skipped malformed URL on line ${lineNumber}`;
  }
}

/**
 * Parse a plain-text or Markdown list of bookmarks.
 *
 * Heading lines become folder hints; a heading of level N replaces any
 * heading at the same or deeper level before it is pushed onto the stack.
 */
export function parseMarkdownBookmarks(text: string): ParseResult {
  const bookmarks: ParsedBookmark[] = [];
  const skipped: ParsedSkippedBookmark[] = [];
  const folders: ParsedFolder[] = [];
  const folderKeys = new Set<string>();
  const warnings: string[] = [];
  const headingStack: Heading[] = [];
  let index = 0;

  function registerFolder(path: string[]): void {
    const key = JSON.stringify(path);
    if (folderKeys.has(key)) return;
    folderKeys.add(key);
    folders.push({ path });
  }

  for (const [lineOffset, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = headingForLine(line);
    if (heading) {
      while (headingStack.length > 0 && headingStack[headingStack.length - 1]!.level >= heading.level) {
        headingStack.pop();
      }
      headingStack.push(heading);
      registerFolder(headingStack.map((item) => item.name));
      continue;
    }

    const currentFolders = headingStack.map((item) => item.name);
    const lineNumber = lineOffset + 1;

    for (const candidate of candidatesForLine(line)) {
      const rowIndex = index++;
      const parsed = parsePublicHttpUrl(candidate.url);

      if (!parsed.ok) {
        const reason = skipReason(parsed.reason);
        const message = skipMessage(parsed.reason, candidate.url, lineNumber);
        warnings.push(message);
        skipped.push({
          index: rowIndex,
          url: candidate.url,
          title: candidate.title || candidate.url,
          tags: [],
          folders: [...currentFolders],
          reason,
          message,
        });
        continue;
      }

      bookmarks.push({
        index: rowIndex,
        url: parsed.href,
        title: candidate.title || parsed.href,
        addDate: null,
        tags: [],
        notes: null,
        folders: [...currentFolders],
      });
    }
  }

  return { bookmarks, skipped, folders, warnings };
}
