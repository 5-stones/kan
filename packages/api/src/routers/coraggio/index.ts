// Coraggio fork-owned API. Registered as `coraggio` in root.ts.
import { createTRPCRouter } from "../../trpc";
import { coraggioAdminRouter } from "./admin";
import { coraggioAuthRouter } from "./auth";
import { coraggioBillingRouter } from "./billing";
import { coraggioBoardsRouter } from "./boards";
import { coraggioContactsRouter } from "./contacts";
import { coraggioSettingsRouter } from "./settings";

export const coraggioRouter = createTRPCRouter({
  admin: coraggioAdminRouter,
  auth: coraggioAuthRouter,
  billing: coraggioBillingRouter,
  boards: coraggioBoardsRouter,
  contacts: coraggioContactsRouter,
  settings: coraggioSettingsRouter,
});
