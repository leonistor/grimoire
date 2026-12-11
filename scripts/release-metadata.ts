import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/**
 * Patterns that name "the current published release" in public documentation.
 * Historical mentions (for example "archives after v1.3.0") are deliberately not
 * matched: only pins that must move with every release are checked.
 */
const CURRENT_RELEASE_PINS: Array<{ label: string; pattern: RegExp }> = [
  { label: "GRIMOIRE_VERSION default", pattern: /GRIMOIRE_VERSION:-(\d+\.\d+\.\d+)/g },
  { label: "Docker image tag", pattern: /goniszewski\/grimoire:(\d+\.\d+\.\d+)/g },
  { label: "version code span", pattern: /`v?(\d+\.\d+\.\d+)`/g },
];

/** Public files whose current-release pins must match the published release. */
export function findStaleReleasePins(files: Array<{ name: string; content: string }>, published: string): string[] {
  const problems: string[] = [];
  for (const file of files) {
    for (const { label, pattern } of CURRENT_RELEASE_PINS) {
      for (const match of file.content.matchAll(pattern)) {
        if (match[1] !== published) {
          problems.push(`${file.name}: ${label} ${match[1]} differs from published release ${published}`);
        }
      }
    }
  }
  return problems;
}

function publicReleaseDocs(root: string): Array<{ name: string; content: string }> {
  const names = ["README.md", "CONTRIBUTING.md", "docker-compose.yml"];
  const docsDir = join(root, "docs");
  if (existsSync(docsDir)) {
    for (const entry of readdirSync(docsDir)) if (entry.endsWith(".md")) names.push(`docs/${entry}`);
  }
  return names
    .filter((name) => existsSync(join(root, name)))
    .map((name) => ({ name, content: readFileSync(join(root, name), "utf8") }));
}

/**
 * This fork publishes only a Docker image and a GitHub Release (with no
 * archive assets), so the maintainer's "Current published release" note in
 * AGENTS.md is the single source of truth for the last published version.
 */
export function publishedRelease(root: string): string {
  const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
  const match = /Current published release: `(\d+\.\d+\.\d+)`/.exec(agents);
  if (!match) throw new Error("AGENTS.md has no 'Current published release' pin");
  return match[1];
}

export function checkReleaseMetadata(root: string): string[] {
  const errors: string[] = [];
  const packageVersion = readJson<{ version: string }>(join(root, "package.json")).version;
  const daemonVersion = readJson<{ version: string }>(join(root, "daemon/package.json")).version;
  const lock = readJson<{ version: string; packages: { "": { version: string } } }>(join(root, "package-lock.json"));
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");

  for (const [name, version] of [
    ["daemon/package.json", daemonVersion],
    ["package-lock.json", lock.version],
    ["package-lock.json root", lock.packages[""].version],
  ]) {
    if (version !== packageVersion) errors.push(`${name} version ${version} differs from package.json ${packageVersion}`);
  }
  if (!readme.includes(`badge/release-${packageVersion}-`)) errors.push("README candidate badge differs from package.json");
  if (!changelog.includes(`## [${packageVersion}] - `)) {
    errors.push("CHANGELOG has no candidate or dated release heading");
  }

  let published: string;
  try {
    published = publishedRelease(root);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return errors;
  }
  errors.push(...findStaleReleasePins(publicReleaseDocs(root), published));
  return errors;
}

function main(): void {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "--check") {
    const errors = checkReleaseMetadata(root);
    if (errors.length) throw new Error(errors.join("\n"));
    console.log("Candidate and published release metadata are consistent.");
    return;
  }
  throw new Error("Usage: bun run scripts/release-metadata.ts [--check]");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
