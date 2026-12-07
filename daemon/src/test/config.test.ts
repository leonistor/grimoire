import { describe, expect, it } from "bun:test";
import { parseBoolean, parsePublicOrigin, parseRpId } from "../config.js";

describe("public origin config", () => {
  it("normalises a valid https origin", () => {
    expect(parsePublicOrigin("https://bookmarks.parsedw.ink/", 3210)).toBe(
      "https://bookmarks.parsedw.ink"
    );
    expect(parsePublicOrigin(undefined, 3210)).toBe("http://localhost:3210");
  });

  it("rejects credentials, paths, wildcards and non-http schemes", () => {
    for (const value of [
      "https://user:pass@example.com",
      "https://example.com/app",
      "https://example.com?x=1",
      "https://*.example.com",
      "ftp://example.com",
    ]) {
      expect(() => parsePublicOrigin(value, 3210)).toThrow();
    }
  });

  it("derives and validates the RP ID", () => {
    expect(parseRpId(undefined, "https://bookmarks.parsedw.ink")).toBe(
      "bookmarks.parsedw.ink"
    );
    expect(parseRpId("localhost", "http://localhost:3210")).toBe("localhost");
    expect(() => parseRpId("https://example.com", "https://example.com")).toThrow();
    expect(() => parseRpId("example.com:443", "https://example.com")).toThrow();
  });

  it("parses explicit booleans and rejects unknown values", () => {
    expect(parseBoolean(undefined, true)).toBe(true);
    expect(parseBoolean("false", true)).toBe(false);
    expect(parseBoolean("1", false)).toBe(true);
    expect(() => parseBoolean("maybe", true)).toThrow();
  });
});
