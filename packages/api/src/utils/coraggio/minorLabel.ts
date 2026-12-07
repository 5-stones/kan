import type { dbClient } from "@kan/db/client";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import { createLogger } from "@kan/logger";
import { MINOR_AGE, MINOR_LABEL_NAME } from "@kan/shared";

import { loadBuiltInBoardTemplate } from "./boardTemplate";
import { getReminderTimeZone, toIsoDateInTimeZone } from "./reminders";

const log = createLogger("coraggio-minor-label");

/** Used when the built-in template has no "minor" label. */
const DEFAULT_MINOR_COLOUR = "#ea580c";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The latest date of birth (YYYY-MM-DD) of someone who is already 18 on `today`
 * (YYYY-MM-DD). Born on Feb 29: 18 on Mar 1 in non-leap years.
 */
export function adultBornOnOrBefore(today: string) {
  const match = ISO_DATE.exec(today);
  if (!match) throw new Error(`Invalid date ${today}`);
  const year = Number(match[1]) - MINOR_AGE;
  const month = match[2] ?? "01";
  let day = match[3] ?? "01";
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === "02" && day === "29" && !isLeap) day = "28";
  return `${year}-${month}-${day}`;
}

/** Whether someone born on `dob` is under 18 on `today`; null when dob isn't a YYYY-MM-DD date. */
export function isMinor(dob: unknown, today: string): boolean | null {
  if (typeof dob !== "string" || !ISO_DATE.test(dob)) return null;
  return dob > adultBornOnOrBefore(today);
}

/** Today (YYYY-MM-DD) in the default reminder time zone. */
export function todayForMinorLabel(now = new Date()) {
  return toIsoDateInTimeZone(now, getReminderTimeZone());
}

function minorLabelColour() {
  try {
    const template = loadBuiltInBoardTemplate();
    const label = template?.labels.find(
      (l) => l.name.toLowerCase() === MINOR_LABEL_NAME,
    );
    return label?.colour ?? DEFAULT_MINOR_COLOUR;
  } catch {
    return DEFAULT_MINOR_COLOUR;
  }
}

/**
 * Adds the "minor" label to contacts under 18 by date of birth (creating the
 * label on their board if it's missing) and removes it from contacts who are
 * 18 or older. Contacts without a date of birth are left alone, so a label
 * added by hand stays.
 */
export async function syncMinorLabel(
  db: dbClient,
  cardIds: number[],
  userId: string,
) {
  const contacts = await coraggioRepo.getCardsDobAndBoard(db, cardIds);
  const today = todayForMinorLabel();
  const labelIdByBoard = new Map<number, number | null>();

  for (const { cardId, boardId, dob } of contacts) {
    const minor = isMinor(dob, today);
    if (minor === null) continue;

    if (!minor) {
      await coraggioRepo.unlinkCardLabelsByName(db, cardId, MINOR_LABEL_NAME);
      continue;
    }

    let labelId = labelIdByBoard.get(boardId);
    if (labelId === undefined) {
      labelId = await coraggioRepo.getBoardLabelIdByName(db, boardId, MINOR_LABEL_NAME);
      if (labelId === null) {
        await coraggioRepo.addMissingBoardLabels(
          db,
          boardId,
          [{ name: MINOR_LABEL_NAME, colourCode: minorLabelColour() }],
          userId,
        );
        labelId = await coraggioRepo.getBoardLabelIdByName(db, boardId, MINOR_LABEL_NAME);
      }
      labelIdByBoard.set(boardId, labelId);
    }
    if (labelId !== null) await coraggioRepo.linkCardLabel(db, cardId, labelId);
  }
}

/** Same, but never fails the request that saved the contact. */
export async function trySyncMinorLabel(
  db: dbClient,
  cardIds: number[],
  userId: string,
) {
  try {
    await syncMinorLabel(db, cardIds, userId);
  } catch (error) {
    log.error({ err: error, cardIds }, "Failed to sync the minor label");
  }
}

/** Removes the "minor" label from contacts who turned 18. Run daily or more often; idempotent. */
export async function removeAgedOutMinorLabels(db: dbClient, now = new Date()) {
  return coraggioRepo.unlinkLabelFromCardsBornOnOrBefore(
    db,
    MINOR_LABEL_NAME,
    adultBornOnOrBefore(todayForMinorLabel(now)),
  );
}
