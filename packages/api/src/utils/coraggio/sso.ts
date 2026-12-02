// Coraggio: Keycloak single sign-on helpers (docs/onboarding/README.md).
import type { dbClient } from "@kan/db/client";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";

let endSessionEndpoint: Promise<string | null> | undefined;

/** The realm's end_session_endpoint, from OIDC_DISCOVERY_URL (fetched once) */
const getEndSessionEndpoint = () => {
  const discoveryUrl = process.env.OIDC_DISCOVERY_URL;
  if (!discoveryUrl) return Promise.resolve(null);

  endSessionEndpoint ??= fetch(discoveryUrl)
    .then((res) => (res.ok ? (res.json() as Promise<{ end_session_endpoint?: string }>) : null))
    .then((config) => config?.end_session_endpoint ?? null)
    .catch(() => null)
    .then((endpoint) => {
      // retry on the next sign-out if discovery failed
      if (!endpoint) endSessionEndpoint = undefined;
      return endpoint;
    });
  return endSessionEndpoint;
};

/**
 * Where to send the browser after Kanbn's own sign-out so the Keycloak session ends too
 * (otherwise /sso signs the user straight back in). Null when the user never signed in with
 * Keycloak or OIDC isn't configured.
 */
export const getKeycloakLogoutUrl = async ({
  db,
  userId,
  postLogoutRedirectUri,
}: {
  db: dbClient;
  userId: string;
  postLogoutRedirectUri: string;
}) => {
  const idToken = await coraggioRepo.getOidcIdToken(db, userId);
  if (!idToken) return null;

  const endpoint = await getEndSessionEndpoint();
  if (!endpoint) return null;

  const url = new URL(endpoint);
  url.searchParams.set("id_token_hint", idToken);
  url.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
  return url.toString();
};
