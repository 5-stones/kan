// Coraggio: creating a diocese's workspace, shared by NSPV admin onboarding (`coraggio.admin.onboardDiocese`)
// and the provision API the admin app calls (pages/api/coraggio/provision).
import { TRPCError } from "@trpc/server";

import type { dbClient } from "@kan/db/client";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { CORAGGIO_ARCHIVE_BOARD_SLUG, CORAGGIO_THEME_ID } from "@kan/shared";
import { generateSlug, generateUID } from "@kan/shared/utils";

import { assertPermission } from "../permissions";
import { getCoraggioAdminEmails } from "./admin";
import { splitMainAndArchiveBoards } from "./boards";
import {
  archiveBoardSnapshot,
  builtInTemplateSnapshot,
  DEFAULT_ARCHIVE_BOARD,
  loadBuiltInBoardTemplate,
} from "./boardTemplate";
import { applyVdRolePermissions } from "./roles";

/** Board name for new dioceses; "coragg.io" hides the name next to the logo. */
export const DEFAULT_DIOCESE_BOARD_NAME = "coragg.io";

/** Adds every other NSPV admin with an account to the workspace as an active admin. */
export async function addNspvAdmins(
  db: dbClient,
  workspaceId: number,
  createdBy: string,
) {
  const adminRole = await permissionRepo.getRoleByWorkspaceIdAndName(
    db,
    workspaceId,
    "admin",
  );
  const existingEmails = await coraggioRepo.getWorkspaceMemberEmails(
    db,
    workspaceId,
  );

  for (const email of getCoraggioAdminEmails()) {
    if (existingEmails.has(email)) continue;
    const user = await userRepo.getByEmail(db, email);
    if (!user) continue;

    await memberRepo.create(db, {
      userId: user.id,
      email: user.email,
      workspaceId,
      createdBy,
      role: "admin",
      roleId: adminRole?.id ?? null,
      status: "active",
    });
  }
}

/** Archive board statuses from the built-in template, or the defaults. */
function archiveBoardSpec() {
  try {
    return loadBuiltInBoardTemplate()?.archiveBoard ?? DEFAULT_ARCHIVE_BOARD;
  } catch {
    return DEFAULT_ARCHIVE_BOARD;
  }
}

/**
 * Creates the workspace's archive board (seminarians, non-candidates) unless it
 * exists, copying labels and custom fields from the main board.
 */
export async function ensureArchiveBoard(
  db: dbClient,
  workspaceId: number,
  userId: string,
) {
  const { main, archive } = splitMainAndArchiveBoards(
    await coraggioRepo.getWorkspaceBoardsWithLists(db, workspaceId),
  );
  if (archive || !main) return;

  const mainBoard = await boardRepo.getByPublicId(db, main.publicId, userId, {
    members: [],
    labels: [],
    lists: [],
    dueDate: [],
    type: "regular",
  });
  if (!mainBoard) return;

  const spec = archiveBoardSpec();
  await boardRepo.createFromSnapshot(db, {
    source: archiveBoardSnapshot(spec, mainBoard),
    workspaceId,
    createdBy: userId,
    slug: CORAGGIO_ARCHIVE_BOARD_SLUG,
    name: spec.name,
    type: "regular",
    themeId: CORAGGIO_THEME_ID,
  });
}

/** Snapshot to clone for a new diocese board: a template board, or the built-in template. */
export async function resolveTemplate(
  db: dbClient,
  userId: string,
  templateBoardPublicId: string | undefined,
) {
  if (!templateBoardPublicId) {
    const builtIn = loadBuiltInBoardTemplate();
    if (!builtIn) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          "No built-in board template is configured (CORAGGIO_BOARD_TEMPLATE); pick a template board",
      });
    }
    return {
      source: builtInTemplateSnapshot(builtIn),
      sourceBoardId: undefined,
    };
  }

  const templateInfo = await boardRepo.getIdByPublicId(
    db,
    templateBoardPublicId,
  );
  if (!templateInfo) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Template board not found",
    });
  }
  const template = await boardRepo.getByPublicId(
    db,
    templateBoardPublicId,
    userId,
    {
      members: [],
      labels: [],
      lists: [],
      dueDate: [],
      type: templateInfo.type,
    },
  );
  if (!template) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Template board not found",
    });
  }
  const templateWorkspace = await workspaceRepo.getByPublicId(
    db,
    template.workspace.publicId,
  );
  if (!templateWorkspace) throw new TRPCError({ code: "NOT_FOUND" });
  await assertPermission(db, userId, templateWorkspace.id, "board:view");

  return {
    source: {
      ...template,
      lists: template.lists.map((list) => ({ ...list, cards: [] })),
    },
    sourceBoardId: templateInfo.id,
  };
}

/**
 * Creates a diocese's workspace: a board cloned from a template (statuses, custom
 * fields, labels), the archive board, Sunday week start, VD role restrictions, and
 * NSPV admins as workspace admins. `creator` (an NSPV admin) becomes its first admin.
 * Callers add the diocese's own people afterwards.
 */
export async function provisionDiocese({
  db,
  creator,
  name,
  boardName = DEFAULT_DIOCESE_BOARD_NAME,
  templateBoardPublicId,
}: {
  db: dbClient;
  creator: { id: string; email: string };
  name: string;
  boardName?: string;
  templateBoardPublicId?: string;
}) {
  // Resolve the template before creating anything
  const { source, sourceBoardId } = await resolveTemplate(
    db,
    creator.id,
    templateBoardPublicId,
  );

  // 1. Workspace (seeds system roles; the creator becomes its admin)
  const workspacePublicId = generateUID();
  const created = await workspaceRepo.create(db, {
    publicId: workspacePublicId,
    name,
    slug: workspacePublicId,
    createdBy: creator.id,
    createdByEmail: creator.email,
    themeId: CORAGGIO_THEME_ID,
  });
  const workspace = await workspaceRepo.getByPublicId(db, workspacePublicId);
  if (!created || !workspace) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  }

  // 2. Board cloned from the template (cross-workspace, so not via board.create)
  const board = await boardRepo.createFromSnapshot(db, {
    source,
    workspaceId: workspace.id,
    createdBy: creator.id,
    slug:
      [generateSlug(boardName)].find(
        (slug) => slug && slug !== CORAGGIO_ARCHIVE_BOARD_SLUG,
      ) ?? generateUID(),
    name: boardName,
    type: "regular",
    sourceBoardId,
    themeId: CORAGGIO_THEME_ID,
  });

  // 3. Archive board, and weeks starting on Sunday
  await ensureArchiveBoard(db, workspace.id, creator.id);
  await workspaceRepo.update(db, workspacePublicId, { weekStartDay: 0 });

  // 4. Roles and NSPV admins
  await applyVdRolePermissions(db, workspace.id);
  await addNspvAdmins(db, workspace.id, creator.id);

  return {
    workspaceId: workspace.id,
    workspacePublicId,
    boardPublicId: board?.publicId,
  };
}
