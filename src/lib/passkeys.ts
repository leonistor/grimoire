import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import {
  beginPasskeyLogin,
  beginPasskeyRegistration,
  verifyPasskeyLogin,
  verifyPasskeyRegistration,
} from "./api";

export { browserSupportsWebAuthn };

/** Run the browser registration ceremony and persist the credential. */
export async function registerPasskey(token: string, name?: string): Promise<void> {
  const options = await beginPasskeyRegistration(token);
  const credential = await startRegistration({ optionsJSON: options.data });
  await verifyPasskeyRegistration(credential, name);
}

/** Run the browser assertion ceremony and start the owner session. */
export async function signInWithPasskey(): Promise<void> {
  const options = await beginPasskeyLogin();
  const credential = await startAuthentication({ optionsJSON: options.data });
  await verifyPasskeyLogin(credential);
}
