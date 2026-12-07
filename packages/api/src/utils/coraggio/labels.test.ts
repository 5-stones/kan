import { describe, expect, it } from "vitest";

import { labelChangeError } from "./labels";

const builtInNames = new Set(["novena", "minor"]);
const vd = { canEditBoard: false, canEditCard: true, builtInNames };

describe("labelChangeError", () => {
  it("lets board editors (NSPV admins) change anything", () => {
    expect(
      labelChangeError({
        ...vd,
        canEditBoard: true,
        existingName: "Novena",
        newName: "minor",
      }),
    ).toBeNull();
  });

  it("refuses users who can't edit cards", () => {
    expect(
      labelChangeError({ ...vd, canEditCard: false, newName: "custom" }),
    ).toMatch(/card:edit/);
  });

  it("lets VDs create, rename and delete custom labels", () => {
    expect(labelChangeError({ ...vd, newName: "custom" })).toBeNull();
    expect(
      labelChangeError({ ...vd, existingName: "custom", newName: "other" }),
    ).toBeNull();
    expect(labelChangeError({ ...vd, existingName: "custom" })).toBeNull();
  });

  it("refuses VDs changing or deleting built-in labels, ignoring case", () => {
    expect(
      labelChangeError({ ...vd, existingName: " Novena ", newName: "Novena" }),
    ).toMatch(/Built-in/);
    expect(labelChangeError({ ...vd, existingName: "MINOR" })).toMatch(
      /Built-in/,
    );
  });

  it("refuses VDs reusing a built-in label's name", () => {
    expect(labelChangeError({ ...vd, newName: "Minor" })).toMatch(/reserved/);
    expect(
      labelChangeError({ ...vd, existingName: "custom", newName: "novena" }),
    ).toMatch(/reserved/);
  });
});
