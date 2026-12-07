import { TRPCError } from "@trpc/server";

import type { dbClient } from "@kan/db/client";
import * as labelRepo from "@kan/db/repository/label.repo";

import { hasPermission } from "../permissions";
import { loadBuiltInBoardTemplate } from "./boardTemplate";

/** Names of the built-in template's labels, lowercased. */
export function builtInLabelNames(): Set<string> {
  const template = loadBuiltInBoardTemplate();
  return new Set(
    (template?.labels ?? []).map((label) => label.name.trim().toLowerCase()),
  );
}

/**
 * Why a label change is refused, or null when it's allowed.
 * Users who can edit the board (NSPV admins) keep upstream behaviour. Everyone
 * else (VDs) needs card:edit and can only manage custom labels: built-in labels
 * (named like a template label, ignoring case) can't be renamed or deleted, and
 * their names can't be reused.
 */
export function labelChangeError({
  canEditBoard,
  canEditCard,
  builtInNames,
  existingName,
  newName,
}: {
  canEditBoard: boolean;
  canEditCard: boolean;
  builtInNames: Set<string>;
  existingName?: string;
  newName?: string;
}): string | null {
  if (canEditBoard) return null;
  if (!canEditCard)
    return "You do not have permission to perform this action (card:edit)";

  const isBuiltIn = (name: string) =>
    builtInNames.has(name.trim().toLowerCase());

  if (existingName !== undefined && isBuiltIn(existingName))
    return "Built-in labels can't be changed";
  if (newName !== undefined && isBuiltIn(newName))
    return "That name is reserved for a built-in label";
  return null;
}

/** Throws FORBIDDEN unless the user may create, update or delete this label. */
export async function assertCanManageLabel(
  db: dbClient,
  userId: string,
  workspaceId: number,
  {
    labelPublicId,
    newName,
  }: { labelPublicId?: string; newName?: string },
) {
  const canEditBoard = await hasPermission(db, userId, workspaceId, "board:edit");
  if (canEditBoard) return;

  const canEditCard = await hasPermission(db, userId, workspaceId, "card:edit");
  const existing = labelPublicId
    ? await labelRepo.getByPublicId(db, labelPublicId)
    : undefined;

  const error = labelChangeError({
    canEditBoard,
    canEditCard,
    builtInNames: builtInLabelNames(),
    existingName: existing?.name,
    newName,
  });
  if (error) throw new TRPCError({ code: "FORBIDDEN", message: error });
}
