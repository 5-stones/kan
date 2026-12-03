import { TRPCError } from "@trpc/server";
import { z } from "zod";

import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";

import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { isCoraggioAdmin } from "../../utils/coraggio/admin";
import { getBillingState } from "../../utils/coraggio/billing";
import { assertPermission } from "../../utils/permissions";

export const coraggioBillingRouter = createTRPCRouter({
  /**
   * The workspace's billing state for the banner and the "payment is due" block
   * (views/coraggio/BillingGate.tsx). NSPV admins are exempt from the block.
   */
  status: protectedProcedure
    .input(z.object({ workspacePublicId: z.string().min(12) }))
    .query(async ({ ctx, input }) => {
      const workspace = await workspaceRepo.getByPublicId(
        ctx.db,
        input.workspacePublicId,
      );
      if (!workspace) throw new TRPCError({ code: "NOT_FOUND" });
      await assertPermission(
        ctx.db,
        ctx.user!.id,
        workspace.id,
        "workspace:view",
      );

      const billing = await coraggioRepo.getWorkspaceBilling(
        ctx.db,
        workspace.id,
      );
      return { ...getBillingState(billing), exempt: isCoraggioAdmin(ctx.user) };
    }),
});
