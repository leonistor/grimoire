import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_VERSION = "v1";

function sign(payload: string, secret: Buffer): string {
  return createHmac("sha256", secret)
    .update(`${TOKEN_VERSION}.${payload}`)
    .digest("base64url");
}

function signaturesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, "base64url");
  const b = Buffer.from(right, "base64url");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Sign a JSON payload as `v1.<base64url(payload)>.<base64url(hmac)>`. */
export function signPayload(payload: unknown, secret: Buffer): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${TOKEN_VERSION}.${encoded}.${sign(encoded, secret)}`;
}

/** Verify the signature and decode the payload; null on any failure. */
export function verifySignedPayload<T>(token: string | undefined, secret: Buffer): T | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return null;

  const payload = parts[1] ?? "";
  const signature = parts[2] ?? "";
  if (!signaturesMatch(signature, sign(payload, secret))) return null;

  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
