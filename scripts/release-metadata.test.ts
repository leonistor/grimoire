import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkReleaseMetadata, findStaleReleasePins, publishedRelease } from "./release-metadata";

const projectRoot = process.cwd();
const publishedVersion = publishedRelease(projectRoot);

function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "grimoire-release-metadata-"));
  for (const path of [
    "package.json", "package-lock.json", "daemon/package.json",
    "README.md", "CHANGELOG.md", "CONTRIBUTING.md", "AGENTS.md", "docker-compose.yml",
  ]) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    copyFileSync(join(projectRoot, path), join(root, path));
  }
  return root;
}

describe("release metadata", () => {
  it("keeps candidate versions coherent and pins public docs to the published release", () => {
    const root = fixtureRoot();
    try {
      expect(checkReleaseMetadata(root)).toEqual([]);
      expect(publishedRelease(root)).toBe(publishedVersion);

      const candidate = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
      const daemonPath = join(root, "daemon/package.json");
      const mismatchedVersion = `${candidate.version}-test`;
      const daemon = JSON.parse(readFileSync(daemonPath, "utf8")) as { version: string };
      writeFileSync(daemonPath, JSON.stringify({ ...daemon, version: mismatchedVersion }));
      expect(checkReleaseMetadata(root)).toContain(
        `daemon/package.json version ${mismatchedVersion} differs from package.json ${candidate.version}`
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reports a missing published-release note instead of reading deleted archive machinery", () => {
    const root = fixtureRoot();
    try {
      const agentsPath = join(root, "AGENTS.md");
      writeFileSync(agentsPath, readFileSync(agentsPath, "utf8").replace(`Current published release: \`${publishedVersion}\``, ""));
      expect(() => publishedRelease(root)).toThrow("AGENTS.md has no 'Current published release' pin");
      expect(checkReleaseMetadata(root)).toContain("AGENTS.md has no 'Current published release' pin");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("re-checks public pins when the published note moves", () => {
    const root = fixtureRoot();
    try {
      const agentsPath = join(root, "AGENTS.md");
      writeFileSync(agentsPath, readFileSync(agentsPath, "utf8").replace(`Current published release: \`${publishedVersion}\``, "Current published release: `0.0.0`"));
      expect(publishedRelease(root)).toBe("0.0.0");
      expect(checkReleaseMetadata(root).some((error) => error.includes("differs from published release 0.0.0"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("stale release pins in public docs", () => {
  const file = (content: string) => [{ name: "docs/x.md", content }];

  it("accepts pins that match the published release and ignores history", () => {
    const content = [
      "image: goniszewski/grimoire:1.4.0",
      "GRIMOIRE_VERSION:-1.4.0",
      "Single-user for `1.4.0`; a `v1.4.0` tag.",
      "Archives after v1.3.0 use a new name; see /path/v1.2.0/old-formula",
    ].join("\n");
    expect(findStaleReleasePins(file(content), "1.4.0")).toEqual([]);
  });

  it("flags each kind of stale current-release pin", () => {
    const content = [
      "image: goniszewski/grimoire:1.3.1",
      "GRIMOIRE_VERSION:-1.3.1",
      "Not supported in `1.3.1`.",
    ].join("\n");
    expect(findStaleReleasePins(file(content), "1.4.0")).toHaveLength(3);
  });
});
