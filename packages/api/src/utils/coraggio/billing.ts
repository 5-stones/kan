// Coraggio: a workspace's billing state, from the status the admin app pushes through the
// provision API (coraggio_workspace_account). Drives the banner and the "payment is due" block.
import type { CoraggioBillingStatus } from "@kan/db/schema";

/** Days before the end date that the banner starts showing (trials, lapsed subscriptions). */
export const BILLING_WARNING_DAYS = 14;

/**
 * Days an active subscription keeps working past its paid-through date: it renews on its own,
 * and the admin app's update (from Stripe's webhook) can lag behind the renewal.
 */
export const ACTIVE_GRACE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export type BillingState =
  /** No billing status (beta and manually onboarded dioceses): never restricted */
  | { state: "none" }
  | {
      state: "ok" | "ending" | "expired";
      status: CoraggioBillingStatus;
      /** End of the trial, or of the paid period; null if unknown */
      endsAt: Date | null;
      /** Whole days left, rounded up (0 once expired) */
      daysLeft: number | null;
    };

export function getBillingState(
  account: {
    billingStatus: CoraggioBillingStatus | null;
    trialEndsAt: Date | null;
    paidThrough: Date | null;
  } | null,
  now = new Date(),
): BillingState {
  const status = account?.billingStatus;
  if (!status) return { state: "none" };

  const endsAt =
    (status === "trialing" ? account.trialEndsAt : account.paidThrough) ?? null;
  if (!endsAt) {
    // A subscription without an end date can't run out; a lapsed one without one is due now
    const lapsed = status === "past_due" || status === "canceled";
    return { state: lapsed ? "expired" : "ok", status, endsAt, daysLeft: null };
  }

  const msLeft = endsAt.getTime() - now.getTime();
  if (status === "active") {
    // No warning: it renews automatically. Due only once the grace period has passed too.
    const expired = msLeft + ACTIVE_GRACE_DAYS * DAY_MS <= 0;
    return expired
      ? { state: "expired", status, endsAt, daysLeft: 0 }
      : {
          state: "ok",
          status,
          endsAt,
          daysLeft: Math.max(0, Math.ceil(msLeft / DAY_MS)),
        };
  }
  if (msLeft <= 0) return { state: "expired", status, endsAt, daysLeft: 0 };

  const daysLeft = Math.ceil(msLeft / DAY_MS);
  return {
    state: daysLeft <= BILLING_WARNING_DAYS ? "ending" : "ok",
    status,
    endsAt,
    daysLeft,
  };
}
