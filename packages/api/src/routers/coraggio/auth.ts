import { TRPCError } from "@trpc/server";
import { env } from "next-runtime-env";

import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { getKeycloakLogoutUrl } from "../../utils/coraggio/sso";

export const coraggioAuthRouter = createTRPCRouter({
  /** Called before signing out: the Keycloak logout URL to visit afterwards, or null */
  logoutUrl: protectedProcedure.mutation(async ({ ctx }) => {
    const userId = ctx.user?.id;
    if (!userId) throw new TRPCError({ code: "UNAUTHORIZED" });

    const baseUrl = env("NEXT_PUBLIC_BASE_URL") ?? "";
    return {
      url: await getKeycloakLogoutUrl({
        db: ctx.db,
        userId,
        postLogoutRedirectUri: `${baseUrl}/login`,
      }),
    };
  }),
});
