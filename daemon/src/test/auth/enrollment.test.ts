import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Config } from "../../config.js";
import { ensureEnrollmentToken, writeEnrollmentTokenFile } from "../../auth/enrollment.js";
import { AuthRepository } from "../../db/auth-repository.js";
import { makeTestDb } from "../helpers/db.js";

type MutableConfig = {
  AUTH_REQUIRED: boolean;
  AUTH_ENROLLMENT_TOKEN: string;
  AUTH_ENROLLMENT_TOKEN_FILE: string;
};

describe("enrolment token setup", () => {
  let db: Database;
  let repo: AuthRepository;
  let dir: string;
  let tokenFile: string;
  const original = {
    AUTH_REQUIRED: Config.AUTH_REQUIRED,
    AUTH_ENROLLMENT_TOKEN: Config.AUTH_ENROLLMENT_TOKEN,
    AUTH_ENROLLMENT_TOKEN_FILE: Config.AUTH_ENROLLMENT_TOKEN_FILE,
  };

  beforeEach(async () => {
    db = makeTestDb();
    repo = new AuthRepository(db);
    dir = await mkdtemp(join(tmpdir(), "grimoire-enrollment-"));
    tokenFile = join(dir, "enrollment-token");
    const config = Config as unknown as MutableConfig;
    config.AUTH_REQUIRED = true;
    config.AUTH_ENROLLMENT_TOKEN = "";
    config.AUTH_ENROLLMENT_TOKEN_FILE = tokenFile;
  });

  afterEach(async () => {
    Object.assign(Config, original);
    db.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("generates a token file on first start and keeps it out of the logs", async () => {
    ensureEnrollmentToken(db);

    const token = (await readFile(tokenFile, "utf8")).trim();
    expect(token.length).toBeGreaterThan(20);
    expect(repo.verifyEnrollmentToken(token)).toBe(true);
    expect((await stat(tokenFile)).mode & 0o777).toBe(0o600);
  });

  it("uses an operator-provided token instead of writing a file", async () => {
    const config = Config as unknown as MutableConfig;
    config.AUTH_ENROLLMENT_TOKEN = "operator-token";

    ensureEnrollmentToken(db);

    expect(repo.verifyEnrollmentToken("operator-token")).toBe(true);
    await expect(readFile(tokenFile, "utf8")).rejects.toThrow();
  });

  it("reloads an existing file so a restart keeps the same token", async () => {
    await writeFile(tokenFile, "file-token\n");

    ensureEnrollmentToken(db);

    expect(repo.verifyEnrollmentToken("file-token")).toBe(true);
  });

  it("clears the token and file once a passkey exists", async () => {
    repo.insertPasskey({
      credentialId: "credential-one",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
    });
    writeEnrollmentTokenFile("stale", tokenFile);

    ensureEnrollmentToken(db);

    expect(repo.hasEnrollmentToken()).toBe(false);
    await expect(readFile(tokenFile, "utf8")).rejects.toThrow();
  });

  it("does nothing while authentication is disabled", () => {
    const config = Config as unknown as MutableConfig;
    config.AUTH_REQUIRED = false;

    ensureEnrollmentToken(db);

    expect(repo.hasEnrollmentToken()).toBe(false);
  });
});
