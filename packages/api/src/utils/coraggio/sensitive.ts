// Coraggio: who may see sensitive contact data, and encrypting/decrypting it on
// the way in and out of the database (docs/features.md → Sensitive data).
import type { dbClient } from "@kan/db/client";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import { createLogger } from "@kan/logger";
import type { SensitivePaths } from "@kan/shared";
import {
  getContactParish,
  getSensitivePaths,
  hasSensitivePaths,
  parseCustomFieldsConfig,
} from "@kan/shared";

import { isCoraggioAdmin } from "./admin";
import type { SensitiveCardData } from "./sensitiveData";
import {
  keepProtected,
  openCard,
  openDescription,
  redactCard,
  sealCard,
  stripEnvelopes,
} from "./sensitiveData";

const log = createLogger("coraggio-sensitive");

type CustomData = Record<string, unknown>;

/** Workspace roles whose members may see sensitive data (guests can't). */
const ROLES_WITH_ACCESS = new Set(["admin", "member"]);

const pathsByConfig = new Map<string, SensitivePaths>();

/** Sensitive paths of a board's fields config (YAML); none when there's no valid config. */
export function sensitivePathsFor(customFieldsConfig: string | null | undefined): SensitivePaths {
  const yaml = customFieldsConfig ?? "";
  const cached = pathsByConfig.get(yaml);
  if (cached) return cached;
  let paths = getSensitivePaths(null);
  if (yaml.trim()) {
    try {
      paths = getSensitivePaths(parseCustomFieldsConfig(yaml));
    } catch {
      // an invalid config has no fields; envelopes still open (openCard walks the data)
    }
  }
  if (pathsByConfig.size > 200) pathsByConfig.clear();
  pathsByConfig.set(yaml, paths);
  return paths;
}

/**
 * Whether the user may see sensitive data in the workspace: a member or admin of
 * the workspace (not a guest) who isn't an NSPV admin. No user (public views): no.
 */
export async function canViewSensitive(
  db: dbClient,
  user: { id: string; email?: string | null } | null | undefined,
  workspaceId: number,
): Promise<boolean> {
  if (!user || isCoraggioAdmin(user)) return false;
  const member = await permissionRepo.getMemberWithRole(db, user.id, workspaceId);
  return !!member && ROLES_WITH_ACCESS.has(member.role);
}

const logDecryptError = (error: unknown) =>
  log.error({ err: error }, "Unable to decrypt sensitive contact data");

/**
 * A card as the user may see it: sensitive values decrypted, or removed when
 * they may not see them.
 */
export function presentCard<T extends { customData?: unknown; description?: string | null }>(
  card: T,
  paths: SensitivePaths,
  canView: boolean,
): T {
  const data: SensitiveCardData = {
    customData: (card.customData as CustomData | null | undefined) ?? null,
    description: card.description ?? null,
  };
  const shown = canView ? openCard(data, logDecryptError) : redactCard(paths, data);
  return {
    ...card,
    ...("customData" in card ? { customData: shown.customData } : {}),
    ...("description" in card ? { description: shown.description ?? "" } : {}),
  };
}

/** Encrypts a card's sensitive values for storage. */
export function sealForStorage(
  paths: SensitivePaths,
  data: { customData?: CustomData | null; description?: string },
): { customData?: CustomData | null; description?: string } {
  if (!hasSensitivePaths(paths)) return data;
  const sealed = sealCard(paths, {
    customData: data.customData ?? null,
    description: data.description ?? null,
  });
  return {
    ...(data.customData !== undefined ? { customData: sealed.customData } : {}),
    ...(data.description !== undefined ? { description: sealed.description ?? "" } : {}),
  };
}

/**
 * A card update's description and customData as they should be stored: encrypted,
 * and for users who may not see sensitive data, with the stored sensitive values
 * kept (they never received them).
 */
export async function prepareCardWrite(
  db: dbClient,
  args: {
    cardId: number;
    user: { id: string; email?: string | null };
    customData?: CustomData | null;
    description?: string;
  },
) {
  const context = await coraggioRepo.getCardSensitiveContext(db, args.cardId);
  const paths = sensitivePathsFor(context?.customFieldsConfig);
  const incoming = { customData: args.customData, description: args.description };
  if (!context || !hasSensitivePaths(paths)) return { ...incoming, paths, canView: true };

  const canView = await canViewSensitive(db, args.user, context.workspaceId);
  const allowed = canView
    ? incoming
    : keepProtected(
        paths,
        {
          customData: (context.customData as CustomData | null) ?? null,
          description: context.description,
        },
        incoming,
      );
  return { ...sealForStorage(paths, allowed), paths, canView };
}

/** A stored description in plain text (for comparisons); null when it can't be decrypted. */
export function openStoredDescription(description: string | null | undefined) {
  try {
    return openDescription(description ?? null);
  } catch (error) {
    logDecryptError(error);
    return null;
  }
}

const isSensitiveField = (paths: SensitivePaths, section: string, field: string) =>
  paths.sections.includes(section) ||
  paths.fields.some((p) => p.section === section && p.field === field) ||
  paths.entryFields.some((p) => p.section === section && p.field === field);

/**
 * Autofill suggestions for a sensitive field (decrypted in the server; the SQL
 * query can't read encrypted values). Null when the field isn't sensitive.
 */
export async function sensitiveFieldValues(
  db: dbClient,
  args: {
    boardId: number;
    workspaceId: number;
    user: { id: string; email?: string | null } | null | undefined;
    fieldKey: string;
    sectionKey?: string;
    limit?: number;
  },
): Promise<string[] | null> {
  const paths = sensitivePathsFor(await coraggioRepo.getBoardFieldsConfig(db, args.boardId));
  if (!args.sectionKey || !isSensitiveField(paths, args.sectionKey, args.fieldKey)) return null;
  if (!(await canViewSensitive(db, args.user, args.workspaceId))) return [];

  const values = new Set<string>();
  for (const card of await coraggioRepo.getBoardCardsData(db, args.boardId)) {
    const { customData } = openCard(
      { customData: (card.customData as CustomData | null) ?? null, description: null },
      logDecryptError,
    );
    const section = customData?.[args.sectionKey];
    const entries = Array.isArray(section) ? section : [section];
    for (const entry of entries) {
      const value =
        entry && typeof entry === "object" ? (entry as CustomData)[args.fieldKey] : undefined;
      if (typeof value === "string" && value.trim()) values.add(value);
    }
  }
  return [...values].sort((a, b) => a.localeCompare(b)).slice(0, args.limit ?? 20);
}

/** customData without its encrypted values (search matches, which never show them). */
export function withoutEncryptedValues(customData: unknown) {
  return stripEnvelopes((customData as CustomData | null) ?? null);
}

/**
 * The contact's parish for an email to `user`: decrypted when they may see
 * sensitive data, else only from unencrypted fields. Remembers access per
 * user and workspace, so one instance serves a whole batch of emails.
 */
export function createEmailParish(db: dbClient) {
  const access = new Map<string, Promise<boolean>>();
  return async (
    user: { id: string; email?: string | null },
    workspaceId: number,
    customData: unknown,
  ) => {
    const key = `${user.id}:${workspaceId}`;
    if (!access.has(key)) access.set(key, canViewSensitive(db, user, workspaceId));
    const data = (customData as CustomData | null) ?? null;
    const shown = (await access.get(key))
      ? openCard({ customData: data, description: null }, logDecryptError).customData
      : stripEnvelopes(data);
    return getContactParish(shown);
  };
}

/**
 * Encrypts the plain-text sensitive values of every card on these boards, deleted
 * ones included (data from before encryption, or fields that became sensitive),
 * and clears the notes text kept on their activities. Idempotent. Returns how
 * many cards changed.
 */
export async function sealExistingCards(
  db: dbClient,
  boards: { id: number; customFieldsConfig: string | null }[],
): Promise<number> {
  let sealed = 0;
  for (const board of boards) {
    const paths = sensitivePathsFor(board.customFieldsConfig);
    if (!hasSensitivePaths(paths)) continue;
    const changedIds: number[] = [];
    // deleted cards too: they're still in the database
    const cards = await coraggioRepo.getBoardCardsData(db, board.id, { includeDeleted: true });
    for (const card of cards) {
      const stored: SensitiveCardData = {
        customData: (card.customData as CustomData | null) ?? null,
        description: card.description,
      };
      const next = sealCard(paths, stored);
      if (JSON.stringify(next) === JSON.stringify(stored)) continue;
      await coraggioRepo.setCardDescriptionAndCustomData(db, card.id, next);
      changedIds.push(card.id);
    }
    if (paths.description) {
      await coraggioRepo.clearDescriptionActivityText(db, cards.map((card) => card.id));
    }
    sealed += changedIds.length;
  }
  return sealed;
}
