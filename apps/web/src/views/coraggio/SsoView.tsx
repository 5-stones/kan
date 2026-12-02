import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect, useRef } from "react";

import { authClient } from "@kan/auth/client";

import { PageHead } from "~/components/PageHead";

/** A same-origin path to return to (rejects absolute and protocol-relative URLs) */
export const safeCallbackPath = (value: unknown, fallback = "/boards") =>
  typeof value === "string" &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !value.startsWith("/\\")
    ? value
    : fallback;

/**
 * /sso?callbackURL=/boards: signs in through Keycloak without showing Kanbn's login page.
 * The onboarding app and its emails link here; with an existing Keycloak session the user
 * lands on callbackURL without seeing a login form.
 */
export default function SsoView() {
  const router = useRouter();
  // Start one sign-in only: React runs effects twice in development, and a second sign-in
  // replaces the first one's state, so Keycloak's redirect back fails with state_mismatch
  const started = useRef(false);

  useEffect(() => {
    if (!router.isReady || started.current) return;
    started.current = true;
    const callbackURL = safeCallbackPath(router.query.callbackURL);

    void (async () => {
      const { data } = await authClient.getSession();
      if (data?.user.id) return router.replace(callbackURL);

      await authClient.signIn.oauth2({
        providerId: "oidc",
        callbackURL,
        // e.g. no pending invite with sign-up locked: LoginView explains and links to the join request
        errorCallbackURL: "/login",
      });
    })();
  }, [router, router.isReady]);

  return (
    <>
      <PageHead title={t`Signing in | coragg.io`} />
      <main className="flex min-h-screen items-center justify-center bg-[#1d1912] text-lg text-white">
        {t`Signing in…`}
      </main>
    </>
  );
}
