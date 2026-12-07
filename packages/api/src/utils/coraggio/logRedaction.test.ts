import { describe, expect, it } from "vitest";

import { redactLogInput } from "./logRedaction";

describe("redactLogInput", () => {
  it("replaces contact data and keeps the rest", () => {
    expect(
      redactLogInput({
        cardPublicId: "abc123def456",
        title: "Theodore",
        description: "<p>notes</p>",
        customData: { spiritual: { homeParish: "St. Anne" } },
      }),
    ).toEqual({
      cardPublicId: "abc123def456",
      title: "Theodore",
      description: "[redacted]",
      customData: "[redacted]",
    });
  });

  it("finds them nested (batched or transformed inputs) and in CSV imports", () => {
    expect(redactLogInput({ json: { csv: "Name,Parish\nA,B", timeZone: "UTC" } })).toEqual({
      json: { csv: "[redacted]", timeZone: "UTC" },
    });
    expect(redactLogInput([{ customData: { a: 1 } }])).toEqual([{ customData: "[redacted]" }]);
  });

  it("leaves empty values and non-objects alone", () => {
    expect(redactLogInput({ description: "", customData: null })).toEqual({
      description: "",
      customData: null,
    });
    expect(redactLogInput("text")).toBe("text");
    expect(redactLogInput(undefined)).toBeUndefined();
  });
});
