import {
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type VerifiedAuthenticationResponse,
  type VerifiedRegistrationResponse,
  type VerifyAuthenticationResponseOpts,
  type VerifyRegistrationResponseOpts,
} from "@simplewebauthn/server";

export interface PasskeyVerifiers {
  verifyRegistration(
    options: VerifyRegistrationResponseOpts
  ): Promise<VerifiedRegistrationResponse>;
  verifyAuthentication(
    options: VerifyAuthenticationResponseOpts
  ): Promise<VerifiedAuthenticationResponse>;
}

export const defaultPasskeyVerifiers: PasskeyVerifiers = {
  verifyRegistration: verifyRegistrationResponse,
  verifyAuthentication: verifyAuthenticationResponse,
};

export function parseTransports(raw: string | null): string[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return undefined;
    const transports = parsed.filter((item): item is string => typeof item === "string");
    return transports.length > 0 ? transports : undefined;
  } catch {
    return undefined;
  }
}

export function isRegistrationCredential(value: unknown): value is RegistrationResponseJSON {
  return typeof value === "object" && value !== null;
}

export function isAuthenticationCredential(value: unknown): value is AuthenticationResponseJSON {
  return typeof value === "object" && value !== null;
}

export function credentialIdFromResponse(value: unknown): string | null {
  if (typeof value !== "object" || value === null) return null;
  const id = (value as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}
