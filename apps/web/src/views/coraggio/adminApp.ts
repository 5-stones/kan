import { env } from "next-runtime-env";

/**
 * The admin app's /start (NEXT_PUBLIC_CORAGGIO_ADMIN_URL), for someone signed in with Keycloak
 * who has no workspace here: it signs them in with the same Keycloak session and sends them to
 * the sign-up wizard, a join request, or "couldn't match your email". from=kanbn stops it from
 * sending them straight back. Null when the admin app isn't configured.
 */
export function adminStartUrl() {
  const adminUrl = env("NEXT_PUBLIC_CORAGGIO_ADMIN_URL")?.replace(/\/$/, "");
  return adminUrl ? `${adminUrl}/start?from=kanbn` : null;
}
