import type { Context, Next } from "hono";
import type { Database } from "bun:sqlite";
import { IntegrationTokenRepository } from "../db/integration-token-repository.js";

const BEARER_REALM = 'Bearer realm="littleimp-local-integrations"';

export function unauthorized(c: Context, detail: string): Response {
  c.header("WWW-Authenticate", BEARER_REALM);
  return c.json(
    {
      type: "https://littleimp.app/problems/integration-token-required",
      title: "Unauthorized",
      status: 401,
      detail,
    },
    401,
    { "Content-Type": "application/problem+json" }
  );
}

export function bearerToken(c: Context): string | null {
  const raw = c.req.header("authorization");
  if (!raw) return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token || null;
}

export function requireIntegrationToken(
  db: Database,
  allowedScopes: ReadonlyArray<"full" | "capture"> = ["full"]
) {
  const repo = new IntegrationTokenRepository(db);

  return async (c: Context, next: Next): Promise<Response | void> => {
    if (c.req.method === "OPTIONS") {
      await next();
      return;
    }

    const token = bearerToken(c);
    if (!token) {
      return unauthorized(c, "A managed integration bearer token is required for this route");
    }

    const record = repo.verify(token);
    if (!record) {
      return unauthorized(c, "The integration bearer token is invalid, rotated, or revoked");
    }

    if (!allowedScopes.includes(record.scope)) {
      return unauthorized(c, "The integration bearer token does not have the required scope");
    }

    await next();
  };
}
