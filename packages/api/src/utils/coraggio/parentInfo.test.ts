import { describe, expect, it } from "vitest";

import { moveParentInfo } from "./parentInfo";

describe("moveParentInfo", () => {
  it("moves the text to the parent notes and keeps the rest", () => {
    expect(
      moveParentInfo({
        personal: { dob: "2010-01-02", parentInfo: "  Greg (father) 555-5555 " },
        contact: { phone: "5555555555" },
      }),
    ).toEqual({
      personal: { dob: "2010-01-02" },
      contact: { phone: "5555555555" },
      parents: { notes: "Greg (father) 555-5555" },
    });
  });

  it("appends to existing notes after a blank line", () => {
    expect(
      moveParentInfo({
        personal: { parentInfo: "old text" },
        parents: { notes: "new notes", contactPermissions: ["email"] },
      }),
    ).toEqual({
      personal: {},
      parents: { notes: "new notes\n\nold text", contactPermissions: ["email"] },
    });
  });

  it("doesn't repeat text that is already in the notes", () => {
    expect(
      moveParentInfo({ personal: { parentInfo: "same" }, parents: { notes: "same" } }),
    ).toEqual({ personal: {}, parents: { notes: "same" } });
  });

  it("drops an empty field without adding notes", () => {
    expect(moveParentInfo({ personal: { parentInfo: null, dob: "2010-01-02" } })).toEqual({
      personal: { dob: "2010-01-02" },
    });
  });

  it("returns null when there's nothing to move (idempotent)", () => {
    expect(moveParentInfo(null)).toBeNull();
    expect(moveParentInfo({ personal: { dob: "2010-01-02" } })).toBeNull();
    expect(moveParentInfo({ parents: { notes: "x" } })).toBeNull();
    const once = moveParentInfo({ personal: { parentInfo: "x" } });
    expect(moveParentInfo(once)).toBeNull();
  });
});
