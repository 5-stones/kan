import { TRPCError } from "@trpc/server";
import { z } from "zod";

import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";

import { createTRPCRouter, protectedProcedure } from "../../trpc";
import {
  coraggioAdminProcedure,
  getCoraggioAdminEmails,
  isCoraggioAdmin,
} from "../../utils/coraggio/admin";
import { loadBuiltInBoardTemplate } from "../../utils/coraggio/boardTemplate";
import { inviteWorkspaceMember } from "../../utils/coraggio/invite";
import {
  addNspvAdmins,
  ensureArchiveBoard,
  provisionDiocese,
} from "../../utils/coraggio/onboarding";
import { applyVdRolePermissions } from "../../utils/coraggio/roles";

const log = createLogger("coraggio-admin");

export const coraggioAdminRouter = createTRPCRouter({
  /** Whether the current user is an NSPV admin (drives admin UI visibility). */
  me: protectedProcedure.query(({ ctx }) => ({
    isAdmin: isCoraggioAdmin(ctx.user),
  })),

  /** NSPV admin emails, so the UI can leave internal staff out of assignee pickers. */
  nspvAdminEmails: protectedProcedure.query(() => getCoraggioAdminEmails()),

  listWorkspaces: coraggioAdminProcedure.query(({ ctx }) =>
    coraggioRepo.listAllWorkspaces(ctx.db),
  ),

  listTemplateBoards: coraggioAdminProcedure.query(({ ctx }) =>
    coraggioRepo.listTemplateBoards(ctx.db),
  ),

  /** The built-in board template (CORAGGIO_BOARD_TEMPLATE), or null when not configured. */
  builtInTemplate: coraggioAdminProcedure.query(() => {
    const template = loadBuiltInBoardTemplate();
    return template && {
      name: template.name,
      lists: template.lists,
      labels: template.labels,
      hasCustomFields: !!template.customFieldsConfig,
    };
  }),

  /**
   * Re-applies Coraggio defaults: VD role restrictions, NSPV admin membership,
   * the archive board and the Sunday week start.
   */
  applyDefaults: coraggioAdminProcedure
    .input(z.object({ workspacePublicId: z.string().min(12) }))
    .mutation(async ({ ctx, input }) => {
      const workspace = await workspaceRepo.getByPublicId(
        ctx.db,
        input.workspacePublicId,
      );
      if (!workspace) throw new TRPCError({ code: "NOT_FOUND" });

      await applyVdRolePermissions(ctx.db, workspace.id);
      await addNspvAdmins(ctx.db, workspace.id, ctx.user!.id);
      await ensureArchiveBoard(ctx.db, workspace.id, ctx.user!.id);
      // weeks start on Sunday (the setting is hidden from VDs)
      await workspaceRepo.update(ctx.db, workspace.publicId, { weekStartDay: 0 });
      return { success: true };
    }),

  /**
   * Interim onboarding for a diocese: a workspace per diocese with a board cloned
   * from a template (statuses, custom fields, labels), VD role restrictions,
   * NSPV admins as workspace admins, and email invites for the VDs.
   * Without templateBoardPublicId the built-in template file is used.
   */
  onboardDiocese: coraggioAdminProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(64),
        boardName: z.string().trim().min(1).max(100),
        templateBoardPublicId: z.string().min(12).optional(),
        vdEmails: z.array(z.string().trim().toLowerCase().email()).max(50),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user!.id;

      const { workspaceId, workspacePublicId, boardPublicId } =
        await provisionDiocese({
          db: ctx.db,
          creator: { id: userId, email: ctx.user!.email },
          name: input.name,
          boardName: input.boardName,
          templateBoardPublicId: input.templateBoardPublicId,
        });

      // Invite VDs (as "member", the restricted VD role)
      const invites = await Promise.all(
        input.vdEmails.map(async (email) => {
          try {
            await inviteWorkspaceMember({
              db: ctx.db,
              auth: ctx.auth,
              workspaceId,
              email,
              invitedBy: userId,
            });
            return { email, invited: true as const };
          } catch (error) {
            log.error({ err: error, email }, "Failed to invite VD during onboarding");
            return {
              email,
              invited: false as const,
              error: error instanceof Error ? error.message : "Unknown error",
            };
          }
        }),
      );

      return { workspacePublicId, boardPublicId, invites };
    }),
});
