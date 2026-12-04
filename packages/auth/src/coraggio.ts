import type { dbClient } from "@kan/db/client";
import * as userRepo from "@kan/db/repository/user.repo";

/**
 * Coraggio: the link in a workspace invitation email. Someone without a Kanbn account registers
 * through the admin app (Keycloak, then their diocese, title and role) instead of having the
 * magic link create a nameless account; their pending invitation is accepted when single sign-on
 * creates the account. Existing users, and installs without the admin app, keep the magic link.
 */
export async function inviteLinkUrl(
  db: dbClient,
  email: string,
  magicLinkUrl: string,
): Promise<string> {
  const adminUrl = process.env.NEXT_PUBLIC_CORAGGIO_ADMIN_URL?.replace(/\/$/, "");
  if (!adminUrl) return magicLinkUrl;
  if (await userRepo.getByEmail(db, email.trim().toLowerCase())) return magicLinkUrl;
  return `${adminUrl}/register?email=${encodeURIComponent(email)}`;
}
