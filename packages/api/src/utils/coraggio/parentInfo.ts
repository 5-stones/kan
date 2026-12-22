// Coraggio: parent info moved from a free-text field in Personal Details
// (personal.parentInfo) to its own Parent / Guardian Information section. The old text is
// kept as that section's notes (parents.notes). Run by Apply defaults.
import type { dbClient } from "@kan/db/client";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";

type CustomData = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value != null && typeof value === "object" && !Array.isArray(value);

/**
 * Moves `personal.parentInfo` to `parents.notes` (appended after a blank line if
 * there are notes already). Returns null when there's nothing to move.
 */
export function moveParentInfo(customData: CustomData | null): CustomData | null {
  if (!isRecord(customData) || !isRecord(customData.personal)) return null;
  if (!("parentInfo" in customData.personal)) return null;

  const { parentInfo, ...personal } = customData.personal;
  const text = typeof parentInfo === "string" ? parentInfo.trim() : "";
  const parents = isRecord(customData.parents) ? customData.parents : {};
  const existing = typeof parents.notes === "string" ? parents.notes.trim() : "";

  const next: CustomData = { ...customData, personal };
  if (text) {
    next.parents = {
      ...parents,
      notes: existing && existing !== text ? `${existing}\n\n${text}` : text,
    };
  }
  return next;
}

/**
 * Moves the old parent info of every card on these boards, deleted ones
 * included. Idempotent. Returns how many cards changed.
 */
export async function moveExistingParentInfo(
  db: dbClient,
  boardIds: number[],
): Promise<number> {
  let moved = 0;
  for (const boardId of boardIds) {
    const cards = await coraggioRepo.getBoardCardsData(db, boardId, { includeDeleted: true });
    for (const card of cards) {
      const next = moveParentInfo((card.customData as CustomData | null) ?? null);
      if (!next) continue;
      await coraggioRepo.setCardDescriptionAndCustomData(db, card.id, {
        customData: next,
        description: card.description,
      });
      moved++;
    }
  }
  return moved;
}
