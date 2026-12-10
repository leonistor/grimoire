import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Database } from "bun:sqlite";
import { Config } from "../config.js";
import { AuthRepository } from "../db/auth-repository.js";
import { log } from "../logger.js";

export function writeEnrollmentTokenFile(
  token: string,
  path = Config.AUTH_ENROLLMENT_TOKEN_FILE
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${token}\n`, { mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Best effort on filesystems that do not support POSIX modes.
  }
}

export function clearEnrollmentTokenFile(path = Config.AUTH_ENROLLMENT_TOKEN_FILE): void {
  try {
    rmSync(path, { force: true });
  } catch (err) {
    log.warn("Could not remove enrolment token file", {
      path,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Prepare first-time enrolment. An operator-provided token wins over the
 * generated file; a configured passkey clears both the stored token and file.
 */
export function ensureEnrollmentToken(db: Database): void {
  const repo = new AuthRepository(db);

  if (!Config.AUTH_REQUIRED) {
    log.info("Authentication disabled", { reason: "AUTH_REQUIRED=false" });
    return;
  }

  if (repo.hasPasskey()) {
    repo.clearEnrollmentToken();
    clearEnrollmentTokenFile();
    log.info("Authentication enabled", { passkeyConfigured: true });
    return;
  }

  if (Config.AUTH_ENROLLMENT_TOKEN) {
    repo.setEnrollmentToken(Config.AUTH_ENROLLMENT_TOKEN);
    log.info("Authentication enabled; enrolment token supplied by AUTH_ENROLLMENT_TOKEN");
    return;
  }

  const path = Config.AUTH_ENROLLMENT_TOKEN_FILE;
  if (existsSync(path)) {
    const token = readFileSync(path, "utf8").trim();
    if (token) {
      repo.setEnrollmentToken(token);
      log.info("Enrolment token loaded", { path });
      return;
    }
  }

  const token = repo.createEnrollmentToken();
  writeEnrollmentTokenFile(token, path);
  log.info("Enrolment token generated", { path });
}
