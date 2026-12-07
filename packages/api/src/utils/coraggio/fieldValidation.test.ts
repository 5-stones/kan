import { describe, expect, it } from "vitest";

import { parseCustomFieldValue, validateFieldValue } from "@kan/shared";

const tel = { title: "Phone", type: "tel" as const };
const email = { title: "Email", type: "email" as const };

describe("validateFieldValue", () => {
  it("needs at least 10 digits in a phone number", () => {
    expect(validateFieldValue(tel, "555-555-555")).toMatch(/10 digits/);
    expect(validateFieldValue(tel, "(555) 555-5555")).toBeNull();
    expect(validateFieldValue(tel, "+1 555 555 5555")).toBeNull();
  });

  it("checks the shape of an email address", () => {
    expect(validateFieldValue(email, "someone@example.org")).toBeNull();
    expect(validateFieldValue(email, "someone@example")).toMatch(/valid email/);
    expect(validateFieldValue(email, "someone example.org")).toMatch(/valid email/);
  });

  it("accepts blank values and other types", () => {
    expect(validateFieldValue(tel, "  ")).toBeNull();
    expect(validateFieldValue(email, "")).toBeNull();
    expect(validateFieldValue({ type: "text" }, "anything")).toBeNull();
  });
});

describe("CSV import of phone numbers and emails", () => {
  it("rejects invalid values", () => {
    expect(parseCustomFieldValue(tel, "555-1234")).toEqual({
      error: '"555-1234": enter a phone number with at least 10 digits',
    });
    expect(parseCustomFieldValue(email, "nope")).toEqual({
      error: '"nope": enter a valid email address',
    });
  });

  it("keeps valid values as typed", () => {
    expect(parseCustomFieldValue(tel, "(555) 555-5555")).toEqual({
      value: "(555) 555-5555",
    });
    expect(parseCustomFieldValue(email, "a@b.org")).toEqual({ value: "a@b.org" });
  });
});
