/**
 * Paths that do not require a credential.
 *
 * HTML navigations are served by the SPA shell middleware before the gate, so
 * this predicate only decides API and asset requests. Keep it small: adding a
 * data route here would expose it without authentication.
 */
export function isStaticAssetPath(path: string): boolean {
  if (path.startsWith("/assets/")) return true;
  return /\/[^/]+\.[^/]+$/.test(path);
}

export function isPublicPath(path: string): boolean {
  if (path === "/health") return true;
  if (path === "/login") return true;
  if (path === "/auth" || path.startsWith("/auth/")) return true;
  if (path === "/capture/bookmarklet" || path === "/capture/bookmarklet.js") return true;
  if (isStaticAssetPath(path)) return true;
  return false;
}
