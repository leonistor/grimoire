import type { Context, Next } from "hono";
import type { Database } from "bun:sqlite";
import { getCookie } from "hono/cookie";
import { IntegrationTokenRepository } from "../db/integration-token-repository.js";
import { bearerToken, unauthorized } from "../lib/integration-auth.js";
import { isPublicPath } from "./paths.js";
import type { SessionService } from "./session.js";

export interface CredentialGateOptions {
  db: Database;
  sessions: SessionService;
  required: boolean;
}

/**
 * The single credential gate for every data route. A session cookie wins only
 * when no Authorization header is present; a malformed or invalid bearer is
 * rejected rather than falling back. Capture-scoped tokens may only call
 * POST /capture.
 */
export function requireCredential(options: CredentialGateOptions) {
  const repo = new IntegrationTokenRepository(options.db);

  return async (c: Context, next: Next): Promise<Response | void> => {
    if (c.req.method === "OPTIONS" || isPublicPath(c.req.path)) {
      await next();
      return;
    }

    const raw = c.req.header("authorization");
    if (raw !== undefined) {
      const token = bearerToken(c);
      if (!token) {
        return unauthorized(c, "Authorization must use a bearer integration token");
      }
      const record = repo.verify(token);
      if (!record) {
        return unauthorized(c, "The integration bearer token is invalid, rotated, or revoked");
      }
      if (record.scope === "capture" && c.req.path !== "/capture") {
        return unauthorized(c, "The integration bearer token does not have the required scope");
      }
      await next();
      return;
    }

    if (!options.required) {
      await next();
      return;
    }

    if (options.sessions.read(c)) {
      await next();
      return;
    }

    return unauthorized(c, "A session cookie or integration bearer token is required");
  };
}

/** Token management and other owner-only routes. Bearer tokens are not enough. */
export function requireSession(sessions: SessionService, required = true) {
  return async (c: Context, next: Next): Promise<Response | void> => {
    if (!required || c.req.method === "OPTIONS") {
      await next();
      return;
    }
    if (!sessions.read(c)) {
      return unauthorized(c, "A session cookie is required for this route");
    }
    await next();
  };
}
