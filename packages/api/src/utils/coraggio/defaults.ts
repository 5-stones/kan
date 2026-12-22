// Coraggio: "Apply Coraggio defaults" for one diocese or all of them (NSPV admin
// page, and POST /api/cron/apply-defaults for scripts). Every step is idempotent.
import type { dbClient } from "@kan/db/client";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import { CORAGGIO_ARCHIVE_BOARD_SLUG, CORAGGIO_THEME_ID } from "@kan/shared";

import { getCoraggioAdminEmails } from "./admin";
import {
  archiveBoardSnapshot,
  DEFAULT_ARCHIVE_BOARD,
  loadBuiltInBoardTemplate,
} from "./boardTemplate";
import { splitMainAndArchiveBoards } from "./boards";
import { moveExistingParentInfo } from "./parentInfo";
import { applyVdRolePermissions } from "./roles";
import { sealExistingCards } from "./sensitive";

const log = createLogger("coraggio-defaults");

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

/**
 * Renames labels the template lists under `renamedFrom` (contacts keep them),
 * then adds the built-in template's labels that the main and archive boards are
 * missing (by name, ignoring case), e.g. a label added to the template after
 * the diocese was onboarded. Other existing labels are left alone.
 */
async function ensureTemplateLabels(
  db: dbClient,
  workspaceId: number,
  userId: string,
) {
  const template = loadBuiltInBoardTemplate();
  if (!template || template.labels.length === 0) return;

  const { main, archive } = splitMainAndArchiveBoards(
    await coraggioRepo.getWorkspaceBoardsWithLists(db, workspaceId),
  );
  const wanted = template.labels.map((label) => ({
    name: label.name,
    colourCode: label.colour,
  }));
  for (const board of [main, archive]) {
    if (!board) continue;
    for (const label of template.labels) {
      for (const former of label.renamedFrom) {
        await coraggioRepo.renameBoardLabel(db, board.id, former, label.name);
      }
    }
    await coraggioRepo.addMissingBoardLabels(db, board.id, wanted, userId);
  }
}

/**
 * Replaces the main and archive boards' contact fields config with the built-in
 * template's, so config changes (new fields, order, validation) reach existing
 * dioceses. Contacts' values are kept.
 */
async function ensureTemplateFieldsConfig(db: dbClient, workspaceId: number) {
  const template = loadBuiltInBoardTemplate();
  if (!template?.customFieldsConfig) return;

  const { main, archive } = splitMainAndArchiveBoards(
    await coraggioRepo.getWorkspaceBoardsWithLists(db, workspaceId),
  );
  for (const board of [main, archive]) {
    if (board) {
      await coraggioRepo.setBoardCustomFieldsConfig(
        db,
        board.id,
        template.customFieldsConfig,
      );
    }
  }
}

/** Encrypts contacts' plain-text sensitive data on the main and archive boards. */
async function ensureSensitiveDataEncrypted(db: dbClient, workspaceId: number) {
  const { main, archive } = splitMainAndArchiveBoards(
    await coraggioRepo.getWorkspaceBoardsWithLists(db, workspaceId),
  );
  const boards = [];
  for (const board of [main, archive]) {
    if (board) {
      boards.push({
        id: board.id,
        customFieldsConfig: await coraggioRepo.getBoardFieldsConfig(db, board.id),
      });
    }
  }
  const sealed = await sealExistingCards(db, boards);
  if (sealed) log.info({ workspaceId, sealed }, "Encrypted sensitive contact data");
}

/** Moves the old free-text parent info into the Parent / Guardian Information section's notes. */
async function ensureParentInfoMoved(db: dbClient, workspaceId: number) {
  const { main, archive } = splitMainAndArchiveBoards(
    await coraggioRepo.getWorkspaceBoardsWithLists(db, workspaceId),
  );
  const boardIds = [main, archive].flatMap((board) => (board ? [board.id] : []));
  const moved = await moveExistingParentInfo(db, boardIds);
  if (moved) log.info({ workspaceId, moved }, "Moved parent info to the parents section");
}

/**
 * Re-applies Coraggio defaults to a workspace: VD role restrictions, NSPV admin
 * membership, the archive board, missing template labels, the template's
 * contact fields config, the move of old parent info, encryption of existing
 * sensitive data, and the Sunday week start. `actorUserId` is recorded as the
 * creator of anything it adds.
 */
export async function applyCoraggioDefaults(
  db: dbClient,
  workspace: { id: number; publicId: string },
  actorUserId: string,
) {
  await applyVdRolePermissions(db, workspace.id);
  await addNspvAdmins(db, workspace.id, actorUserId);
  await ensureArchiveBoard(db, workspace.id, actorUserId);
  await ensureTemplateLabels(db, workspace.id, actorUserId);
  await ensureTemplateFieldsConfig(db, workspace.id);
  await ensureParentInfoMoved(db, workspace.id);
  await ensureSensitiveDataEncrypted(db, workspace.id);
  // weeks start on Sunday (the setting is hidden from VDs)
  await workspaceRepo.update(db, workspace.publicId, { weekStartDay: 0 });
}

export interface ApplyDefaultsResult {
  workspacePublicId: string;
  name: string;
  status: "applied" | "skipped" | "failed";
  error?: string;
}

/**
 * Applies the defaults to every diocese: each workspace with a pipeline board
 * (others, like an empty workspace, are skipped). One failing workspace doesn't
 * stop the others.
 */
export async function applyCoraggioDefaultsToAll(
  db: dbClient,
  actorUserId: string,
): Promise<ApplyDefaultsResult[]> {
  const results: ApplyDefaultsResult[] = [];
  for (const { publicId, name } of await coraggioRepo.listAllWorkspaces(db)) {
    const result: ApplyDefaultsResult = { workspacePublicId: publicId, name, status: "applied" };
    try {
      const workspace = await workspaceRepo.getByPublicId(db, publicId);
      const { main } = workspace
        ? splitMainAndArchiveBoards(await coraggioRepo.getWorkspaceBoardsWithLists(db, workspace.id))
        : { main: undefined };
      if (!workspace || !main) {
        result.status = "skipped";
      } else {
        await applyCoraggioDefaults(db, workspace, actorUserId);
      }
    } catch (error) {
      result.status = "failed";
      result.error = error instanceof Error ? error.message : String(error);
      log.error({ err: error, workspacePublicId: publicId }, "Failed to apply defaults");
    }
    results.push(result);
  }
  return results;
}

/** The user scripts act as: the first NSPV admin (CORAGGIO_ADMIN_EMAILS) with an account. */
export async function getDefaultsActor(db: dbClient) {
  for (const email of getCoraggioAdminEmails()) {
    const user = await userRepo.getByEmail(db, email);
    if (user) return user;
  }
  return null;
}
