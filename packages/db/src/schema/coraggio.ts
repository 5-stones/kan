// Coraggio fork-owned tables. Kept in a separate file to avoid upstream merge conflicts.
import { relations } from "drizzle-orm";
import {
  bigint,
  boolean,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./users";
import { workspaces } from "./workspaces";

export const coraggioUserSettings = pgTable("coraggio_user_settings", {
  userId: uuid("userId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // Global switch for automated emails (follow-up reminders, assignments, mentions)
  emailNotificationsEnabled: boolean("emailNotificationsEnabled")
    .notNull()
    .default(true),
  // IANA time zone for the daily follow-up digest (~7am local); null = CORAGGIO_REMINDER_TZ
  timeZone: text("timeZone"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt"),
}).enableRLS();

export const coraggioUserSettingsRelations = relations(
  coraggioUserSettings,
  ({ one }) => ({
    user: one(users, {
      fields: [coraggioUserSettings.userId],
      references: [users.id],
    }),
  }),
);

/** Subscription states, as the admin app reports them (from Stripe). */
export const coraggioBillingStatuses = [
  "trialing",
  "active",
  "past_due",
  "canceled",
] as const;
export type CoraggioBillingStatus = (typeof coraggioBillingStatuses)[number];

/**
 * A workspace's diocese account, written by the admin app through the provision API
 * (pages/api/coraggio/provision): the Keycloak organization it belongs to, and its
 * billing status. Workspaces without a row (or without a billing status) are never restricted.
 */
export const coraggioWorkspaceAccounts = pgTable("coraggio_workspace_account", {
  workspaceId: bigint("workspaceId", { mode: "number" })
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  // Keycloak organization alias (the diocese); one workspace per organization
  organization: text("organization").unique(),
  billingStatus: text("billingStatus").$type<CoraggioBillingStatus>(),
  // Access ends at trialEndsAt while trialing, and at paidThrough otherwise
  trialEndsAt: timestamp("trialEndsAt"),
  paidThrough: timestamp("paidThrough"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt"),
}).enableRLS();

export const coraggioWorkspaceAccountsRelations = relations(
  coraggioWorkspaceAccounts,
  ({ one }) => ({
    workspace: one(workspaces, {
      fields: [coraggioWorkspaceAccounts.workspaceId],
      references: [workspaces.id],
    }),
  }),
);
