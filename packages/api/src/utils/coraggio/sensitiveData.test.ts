import { randomBytes } from "crypto";
import { describe, expect, it, vi } from "vitest";

import type { SensitivePaths } from "@kan/shared";
import { getSensitivePaths, parseCustomFieldsConfig } from "@kan/shared";

import {
  decryptString,
  encryptString,
  getKeyring,
  isEnvelope,
  keepProtected,
  openCard,
  redactCard,
  sealCard,
  stripEnvelopes,
} from "./sensitiveData";

const keyA = randomBytes(32).toString("base64");
const keyB = randomBytes(32).toString("base64");
const keyring = getKeyring(`k1:${keyA}`);

const paths: SensitivePaths = {
  sections: ["spiritual"],
  fields: [{ section: "personal", field: "secret" }],
  entryFields: [{ section: "log", field: "notes" }],
  description: true,
};

const card = {
  customData: {
    personal: { email: "a@example.com", secret: "hidden" },
    spiritual: { homeParish: "St. Anne", sacraments: ["baptism"] },
    log: [{ date: "2026-12-01", form: "Call", notes: "Talked about seminary" }],
    meta: { starred: true },
  },
  description: "<p>Private notes</p>",
};

const fail = () => {
  throw new Error("unexpected decryption error");
};

describe("keys", () => {
  it("requires a key", () => {
    expect(() => getKeyring("")).toThrow(/not set/);
  });

  it("rejects a key that isn't 32 bytes", () => {
    expect(() => getKeyring(`k1:${randomBytes(16).toString("base64")}`)).toThrow(/32 bytes/);
  });

  it("encrypts with the first key and decrypts with any listed key", () => {
    const old = getKeyring(`k0:${keyB}`);
    const token = encryptString("parish", old);
    const rotated = getKeyring(`k1:${keyA},k0:${keyB}`);
    expect(decryptString(token, rotated)).toBe("parish");
    expect(encryptString("x", rotated)).toMatch(/^v1:k1:/);
  });

  it("fails with an unknown or wrong key", () => {
    const token = encryptString("parish", keyring);
    expect(() => decryptString(token, getKeyring(`k2:${keyB}`))).toThrow(/Unknown encryption key/);
    expect(() => decryptString(token, getKeyring(`k1:${keyB}`))).toThrow();
  });
});

describe("sealCard / openCard", () => {
  it("encrypts the sensitive paths only, and opens them again", () => {
    const sealed = sealCard(paths, card, keyring);
    const data = sealed.customData ?? {};

    expect(isEnvelope(data.spiritual)).toBe(true);
    expect((data.personal as Record<string, unknown>).email).toBe("a@example.com");
    expect(isEnvelope((data.personal as Record<string, unknown>).secret)).toBe(true);
    const [entry] = data.log as Record<string, unknown>[];
    expect(entry?.date).toBe("2026-12-01");
    expect(isEnvelope(entry?.notes)).toBe(true);
    expect(sealed.description).toMatch(/^\$enc:v1:k1:/);
    expect(JSON.stringify(sealed)).not.toContain("St. Anne");
    expect(JSON.stringify(sealed)).not.toContain("seminary");

    expect(openCard(sealed, fail, keyring)).toEqual(card);
  });

  it("doesn't encrypt twice, or encrypt empty values", () => {
    const once = sealCard(paths, card, keyring);
    expect(sealCard(paths, once, keyring)).toEqual(once);
    const empty = sealCard(paths, { customData: { spiritual: null }, description: "" }, keyring);
    expect(empty).toEqual({ customData: { spiritual: null }, description: "" });
  });

  it("turns a value that can't be decrypted into null and reports it", () => {
    const sealed = sealCard(paths, card, getKeyring(`k1:${keyB}`));
    const onError = vi.fn();
    const opened = openCard(sealed, onError, keyring);
    expect(opened.customData?.spiritual).toBeNull();
    expect(opened.description).toBeNull();
    expect(onError).toHaveBeenCalled();
  });
});

describe("redactCard", () => {
  it("removes sensitive and encrypted values", () => {
    const sealed = sealCard(paths, card, keyring);
    const redacted = redactCard(paths, sealed);
    expect(redacted.customData).toEqual({
      personal: { email: "a@example.com" },
      log: [{ date: "2026-12-01", form: "Call" }],
      meta: { starred: true },
    });
    expect(redacted.description).toBe("");
  });

  it("removes plain-text sensitive values not encrypted yet", () => {
    expect(redactCard(paths, card).customData?.spiritual).toBeUndefined();
  });

  it("removes envelopes outside the configured paths", () => {
    const data = { other: { $enc: "v1:k1:abc" }, kept: "yes" };
    expect(stripEnvelopes(data)).toEqual({ kept: "yes" });
  });
});

describe("keepProtected", () => {
  const stored = sealCard(paths, card, keyring);
  const storedData = stored.customData ?? {};

  it("keeps the stored sensitive values against a write that lacks them", () => {
    const incoming = {
      customData: {
        personal: { email: "new@example.com" },
        log: [{ date: "2026-12-01", form: "Call" }],
        meta: { starred: false },
      },
      description: "",
    };
    const result = keepProtected(paths, stored, incoming);
    const data = result.customData ?? {};
    expect(data.spiritual).toEqual(storedData.spiritual);
    expect(data.log).toEqual(storedData.log);
    expect(data.personal).toEqual({
      email: "new@example.com",
      secret: (storedData.personal as Record<string, unknown>).secret,
    });
    expect(data.meta).toEqual({ starred: false });
    expect("description" in result).toBe(false);
  });

  it("drops sensitive values the writer sends", () => {
    const result = keepProtected(
      paths,
      { customData: null, description: null },
      { customData: { spiritual: { homeParish: "Forged" } }, description: "x" },
    );
    expect(result.customData?.spiritual).toBeUndefined();
    expect(result.description).toBeUndefined();
  });

  it("leaves customData alone when the write doesn't change it", () => {
    expect(keepProtected(paths, stored, { description: "x" })).toEqual({});
  });
});

describe("getSensitivePaths", () => {
  it("reads the sensitive flags of the config", () => {
    const config = parseCustomFieldsConfig(`
main:
  fields:
    description:
      sensitive: true
    nickname:
      type: text
      title: Nickname
      sensitive: true
spiritual:
  title: Spiritual
  type: section
  sensitive: true
  fields:
    homeParish: { type: text, title: Home Parish }
log:
  title: Log
  type: timeseries
  fields:
    date: { type: date, title: Date }
    notes: { type: textarea, title: Notes, sensitive: true }
`);
    expect(getSensitivePaths(config)).toEqual({
      sections: ["spiritual"],
      fields: [{ section: "main", field: "nickname" }],
      entryFields: [{ section: "log", field: "notes" }],
      description: true,
    });
  });
});
