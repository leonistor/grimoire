import type { Database } from "bun:sqlite";
import { AuthRepository } from "../../db/auth-repository.js";
import { SessionService } from "../../auth/session.js";

/** A valid session cookie header for a test database. */
export function sessionCookie(db: Database): string {
  const sessions = new SessionService(new AuthRepository(db));
  return `${sessions.cookieName}=${sessions.issue()}`;
}
