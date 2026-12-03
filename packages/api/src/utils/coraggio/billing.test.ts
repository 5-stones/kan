import { describe, expect, it } from "vitest";

import {
  ACTIVE_GRACE_DAYS,
  BILLING_WARNING_DAYS,
  getBillingState,
} from "./billing";

const now = new Date("2027-03-01T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);

describe("getBillingState", () => {
  it("never restricts a workspace without a billing status", () => {
    expect(getBillingState(null, now)).toEqual({ state: "none" });
    expect(
      getBillingState(
        { billingStatus: null, trialEndsAt: days(-5), paidThrough: null },
        now,
      ),
    ).toEqual({ state: "none" });
  });

  it("uses the trial end while trialing, and the paid-through date otherwise", () => {
    const account = { trialEndsAt: days(3), paidThrough: days(200) };
    expect(
      getBillingState({ ...account, billingStatus: "trialing" }, now),
    ).toMatchObject({
      state: "ending",
      daysLeft: 3,
    });
    expect(
      getBillingState({ ...account, billingStatus: "past_due" }, now),
    ).toMatchObject({
      state: "ok",
      daysLeft: 200,
    });
  });

  it("warns a trial within the warning window and expires it after the end date", () => {
    const at = (n: number) =>
      getBillingState(
        { billingStatus: "trialing", trialEndsAt: days(n), paidThrough: null },
        now,
      ).state;
    expect(at(BILLING_WARNING_DAYS + 1)).toBe("ok");
    expect(at(BILLING_WARNING_DAYS)).toBe("ending");
    expect(at(0.5)).toBe("ending");
    expect(at(0)).toBe("expired");
    expect(at(-30)).toBe("expired");
  });

  it("never warns an active subscription, and blocks it only after the grace period", () => {
    const at = (n: number) =>
      getBillingState(
        { billingStatus: "active", trialEndsAt: null, paidThrough: days(n) },
        now,
      ).state;
    expect(at(1)).toBe("ok");
    expect(at(-1)).toBe("ok");
    expect(at(-ACTIVE_GRACE_DAYS + 0.1)).toBe("ok");
    expect(at(-ACTIVE_GRACE_DAYS)).toBe("expired");
  });

  it("warns and expires lapsed subscriptions by their paid-through date", () => {
    expect(
      getBillingState(
        { billingStatus: "past_due", trialEndsAt: null, paidThrough: days(2) },
        now,
      ).state,
    ).toBe("ending");
    expect(
      getBillingState(
        { billingStatus: "canceled", trialEndsAt: null, paidThrough: days(-1) },
        now,
      ).state,
    ).toBe("expired");
  });

  it("treats a lapsed subscription without an end date as due", () => {
    expect(
      getBillingState(
        { billingStatus: "past_due", trialEndsAt: null, paidThrough: null },
        now,
      ).state,
    ).toBe("expired");
    expect(
      getBillingState(
        { billingStatus: "active", trialEndsAt: null, paidThrough: null },
        now,
      ).state,
    ).toBe("ok");
  });
});
