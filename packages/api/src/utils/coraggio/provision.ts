// Coraggio: the provision API that the admin app (sign-up, join requests, billing) calls
// server to server. The routes in apps/web/src/pages/api/coraggio/provision are thin wrappers
// around these functions. Authorized with `Authorization: Bearer $CORAGGIO_PROVISION_SECRET`.
import { z } from "zod";

import type { dbClient } from "@kan/db/client";
import * as coraggioRepo from "@kan/db/repository/coraggio.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import { coraggioBillingStatuses } from "@kan/db/schema";

import { getCoraggioAdminEmails } from "./admin";
import { getBillingState } from "./billing";
import { addWorkspaceMember } from "./invite";
import { provisionDiocese } from "./onboarding";

export class ProvisionError extends Error {
  constructor(
    public status: 400 | 404 | 409 | 500,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The user the provision API acts as (creator of workspaces and invitations): the first
 * NSPV admin (`CORAGGIO_ADMIN_EMAILS`) with a Kanbn account.
 */
export async function getProvisionUser(db: dbClient) {
  for (const email of getCoraggioAdminEmails()) {
    const user = await userRepo.getByEmail(db, email);
    if (user) return { id: user.id, email: user.email };
  }
  throw new ProvisionError(
    500,
    "No NSPV admin (CORAGGIO_ADMIN_EMAILS) has an account to provision as",
  );
}

const organizationSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(
    /^[a-z0-9-]+$/,
    "a Keycloak organization alias (lowercase, digits, dashes)",
  );

const memberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["admin", "member"]).default("member"),
});

export const createWorkspaceInput = z.object({
  name: z.string().trim().min(1).max(64),
  boardName: z.string().trim().min(1).max(100).optional(),
  /** Keycloak organization alias. A second call for the same organization returns its workspace. */
  organization: organizationSchema.optional(),
  /** People to add (no email is sent); see addWorkspaceMember */
  members: z.array(memberSchema).max(50).default([]),
});

export const updateWorkspaceInput = z
  .object({
    organization: organizationSchema.nullable().optional(),
    billingStatus: z.enum(coraggioBillingStatuses).nullable().optional(),
    trialEndsAt: z.coerce.date().nullable().optional(),
    paidThrough: z.coerce.date().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

export const addMemberInput = memberSchema;

type WorkspaceRow = NonNullable<
  Awaited<ReturnType<typeof coraggioRepo.getWorkspaceWithAccount>>
>;

/** The JSON shape of a workspace in provision API responses. */
export function serializeWorkspace(workspace: WorkspaceRow, now = new Date()) {
  const billing = getBillingState(workspace, now);
  return {
    publicId: workspace.publicId,
    name: workspace.name,
    createdAt: workspace.createdAt,
    organization: workspace.organization,
    billing: {
      status: workspace.billingStatus,
      trialEndsAt: workspace.trialEndsAt,
      paidThrough: workspace.paidThrough,
      state: billing.state,
    },
  };
}

async function requireWorkspace(db: dbClient, publicId: string) {
  const workspace = await coraggioRepo.getWorkspaceWithAccount(db, publicId);
  if (!workspace) throw new ProvisionError(404, "Workspace not found");
  return workspace;
}

/**
 * Creates a diocese's workspace (see provisionDiocese) and adds its people. With an
 * organization that already has a workspace, returns that one instead (`created: false`),
 * so the admin app can retry safely.
 */
export async function createWorkspace(
  db: dbClient,
  input: z.infer<typeof createWorkspaceInput>,
) {
  if (input.organization) {
    const existing = await coraggioRepo.getWorkspaceByOrganization(
      db,
      input.organization,
    );
    if (existing) {
      return {
        created: false,
        workspace: serializeWorkspace(existing),
        boardPublicId: null,
      };
    }
  }

  const creator = await getProvisionUser(db);
  const { workspaceId, workspacePublicId, boardPublicId } =
    await provisionDiocese({
      db,
      creator,
      name: input.name,
      boardName: input.boardName,
    });
  if (input.organization) {
    await coraggioRepo.upsertWorkspaceAccount(db, workspaceId, {
      organization: input.organization,
    });
  }
  for (const member of input.members) {
    await addWorkspaceMember({
      db,
      workspaceId,
      email: member.email,
      role: member.role,
      addedBy: creator.id,
    });
  }

  return {
    created: true,
    workspace: serializeWorkspace(
      await requireWorkspace(db, workspacePublicId),
    ),
    boardPublicId: boardPublicId ?? null,
  };
}

/** A workspace by public ID, or the one linked to an organization. */
export async function findWorkspace(
  db: dbClient,
  by: { publicId: string } | { organization: string },
) {
  const workspace =
    "publicId" in by
      ? await coraggioRepo.getWorkspaceWithAccount(db, by.publicId)
      : await coraggioRepo.getWorkspaceByOrganization(db, by.organization);
  return workspace ? serializeWorkspace(workspace) : null;
}

/** Links a workspace to an organization and/or sets its billing status. */
export async function updateWorkspace(
  db: dbClient,
  publicId: string,
  input: z.infer<typeof updateWorkspaceInput>,
) {
  const workspace = await requireWorkspace(db, publicId);
  if (input.organization) {
    const linked = await coraggioRepo.getWorkspaceByOrganization(
      db,
      input.organization,
    );
    if (linked && linked.publicId !== publicId) {
      throw new ProvisionError(
        409,
        `Organization ${input.organization} already has workspace ${linked.publicId}`,
      );
    }
  }
  await coraggioRepo.upsertWorkspaceAccount(db, workspace.id, input);
  return serializeWorkspace(await requireWorkspace(db, publicId));
}

/** Members and pending invitations, for the join-request screen and approver checks. */
export async function listMembers(db: dbClient, publicId: string) {
  const workspace = await requireWorkspace(db, publicId);
  const members = await coraggioRepo.getWorkspaceMembersForProvision(
    db,
    workspace.id,
  );
  const nspvAdmins = new Set(getCoraggioAdminEmails());
  return members.map((member) => ({
    ...member,
    // NSPV staff are admins of every workspace; the admin app leaves them out of diocese lists
    isNspvAdmin: nspvAdmins.has(member.email.toLowerCase()),
  }));
}

/** Adds someone (an approved join request); no email is sent. */
export async function addMember(
  db: dbClient,
  publicId: string,
  input: z.infer<typeof addMemberInput>,
) {
  const workspace = await requireWorkspace(db, publicId);
  const creator = await getProvisionUser(db);
  const member = await addWorkspaceMember({
    db,
    workspaceId: workspace.id,
    email: input.email,
    role: input.role,
    addedBy: creator.id,
  });
  return {
    created: member.created,
    member: {
      publicId: member.publicId,
      email: member.email,
      role: member.role,
      status: member.status,
    },
  };
}
