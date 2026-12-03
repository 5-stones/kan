import { describe, expect, it } from "vitest";

import { isBearerAuthorized } from "./bearer";

describe("isBearerAuthorized", () => {
  it("accepts the configured secret", () => {
    expect(isBearerAuthorized("Bearer s3cret", "s3cret")).toBe(true);
  });

  it("rejects a wrong, missing or differently sized header", () => {
    expect(isBearerAuthorized("Bearer nope!!", "s3cret")).toBe(false);
    expect(isBearerAuthorized(undefined, "s3cret")).toBe(false);
    expect(isBearerAuthorized("s3cret", "s3cret")).toBe(false);
  });

  it("rejects everything when no secret is configured", () => {
    expect(isBearerAuthorized("Bearer ", undefined)).toBe(false);
    expect(isBearerAuthorized("Bearer ", "")).toBe(false);
  });
});
