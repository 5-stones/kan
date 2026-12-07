// Coraggio: encryption of sensitive contact data (docs/features.md → Sensitive data).
// Pure functions: no database access, so they're easy to test.
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

import type { SensitivePaths } from "@kan/shared";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Prefix of an encrypted card.description */
export const DESCRIPTION_PREFIX = "$enc:";

/** An encrypted JSON value inside card.customData */
export interface Envelope {
  $enc: string;
}

type Json = unknown;
type CustomData = Record<string, unknown>;

export interface SensitiveCardData {
  customData: CustomData | null;
  description: string | null;
}

// ─── Keys ─────────────────────────────────────────────────────────────────────

interface Keyring {
  current: { id: string; key: Buffer };
  byId: Map<string, Buffer>;
}

let cached: { raw: string; keyring: Keyring } | null = null;

/**
 * ENCRYPTION_KEYS: "k1:<base64 32 bytes>[,k0:<base64>]". The first key
 * encrypts; every listed key decrypts (for rotation).
 */
export function getKeyring(raw = process.env.ENCRYPTION_KEYS ?? ""): Keyring {
  if (cached?.raw === raw) return cached.keyring;
  const entries = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf(":");
      const id = part.slice(0, separator);
      const key = Buffer.from(part.slice(separator + 1), "base64");
      if (separator < 1 || !/^[A-Za-z0-9_-]+$/.test(id) || key.length !== 32) {
        throw new Error(
          'ENCRYPTION_KEYS must be "<id>:<base64 of 32 bytes>", comma-separated',
        );
      }
      return { id, key };
    });
  const [current] = entries;
  if (!current) {
    throw new Error("ENCRYPTION_KEYS is not set: sensitive contact data can't be encrypted");
  }
  const keyring = { current, byId: new Map(entries.map((e) => [e.id, e.key])) };
  cached = { raw, keyring };
  return keyring;
}

// ─── Strings ──────────────────────────────────────────────────────────────────

/** "v1:<keyId>:<base64 iv|ciphertext|tag>" */
export function encryptString(plaintext: string, keyring = getKeyring()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, keyring.current.key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const payload = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]).toString("base64");
  return `${VERSION}:${keyring.current.id}:${payload}`;
}

export function decryptString(token: string, keyring = getKeyring()): string {
  const [version, keyId, payload] = token.split(":");
  if (version !== VERSION || !keyId || !payload) throw new Error("Unknown encrypted value format");
  const key = keyring.byId.get(keyId);
  if (!key) throw new Error(`Unknown encryption key "${keyId}"`);
  const data = Buffer.from(payload, "base64");
  const decipher = createDecipheriv(ALGORITHM, key, data.subarray(0, IV_BYTES));
  decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
  return Buffer.concat([
    decipher.update(data.subarray(IV_BYTES, data.length - TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}

// ─── Values ───────────────────────────────────────────────────────────────────

export function isEnvelope(value: unknown): value is Envelope {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    typeof (value as Envelope).$enc === "string"
  );
}

const isEmpty = (value: unknown) =>
  value === undefined || value === null || value === "";

export function sealValue(value: Json, keyring?: Keyring): Json {
  if (isEmpty(value) || isEnvelope(value)) return value;
  return { $enc: encryptString(JSON.stringify(value), keyring) };
}

/** The decrypted value; undefined when it can't be decrypted (logged by the caller). */
export function openValue(value: Json, keyring?: Keyring): Json {
  if (!isEnvelope(value)) return value;
  return JSON.parse(decryptString(value.$enc, keyring)) as Json;
}

export function isSealedDescription(description: string | null | undefined) {
  return !!description && description.startsWith(DESCRIPTION_PREFIX);
}

export function sealDescription(description: string | null, keyring?: Keyring) {
  if (!description || isSealedDescription(description)) return description;
  return DESCRIPTION_PREFIX + encryptString(description, keyring);
}

export function openDescription(description: string | null, keyring?: Keyring) {
  if (!description || !isSealedDescription(description)) return description;
  return decryptString(description.slice(DESCRIPTION_PREFIX.length), keyring);
}

// ─── Cards ────────────────────────────────────────────────────────────────────

const asRecord = (value: unknown): CustomData | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as CustomData) : null;

/** Applies `fn` to every sensitive value of customData, returning a copy. */
function mapSensitive(
  paths: SensitivePaths,
  customData: CustomData | null,
  fn: (value: Json) => Json,
): CustomData | null {
  if (!customData) return customData;
  const data: CustomData = { ...customData };

  for (const section of paths.sections) {
    if (section in data) data[section] = fn(data[section]);
  }
  for (const { section, field } of paths.fields) {
    const values = asRecord(data[section]);
    if (values && field in values) data[section] = { ...values, [field]: fn(values[field]) };
  }
  for (const { section, field } of paths.entryFields) {
    const entries: unknown = data[section];
    if (!Array.isArray(entries)) continue;
    data[section] = (entries as unknown[]).map((entry) => {
      const values = asRecord(entry);
      return values && field in values ? { ...values, [field]: fn(values[field]) } : entry;
    });
  }
  return data;
}

/**
 * Replaces every envelope anywhere in a JSON value (not only at the configured
 * paths, so values sealed under an older config still open or get removed).
 * `fn` returning undefined drops the value from objects and arrays.
 */
function mapEnvelopes(value: Json, fn: (envelope: Envelope) => Json): Json {
  if (isEnvelope(value)) return fn(value);
  if (Array.isArray(value)) {
    return value.map((item) => mapEnvelopes(item, fn)).filter((item) => item !== undefined);
  }
  const record = asRecord(value);
  if (!record) return value;
  const result: CustomData = {};
  for (const [key, item] of Object.entries(record)) {
    const mapped = mapEnvelopes(item, fn);
    if (mapped !== undefined) result[key] = mapped;
  }
  return result;
}

/** Encrypts the sensitive values that aren't encrypted yet. */
export function sealCard(
  paths: SensitivePaths,
  card: SensitiveCardData,
  keyring?: Keyring,
): SensitiveCardData {
  return {
    customData: mapSensitive(paths, card.customData, (value) => sealValue(value, keyring)),
    description: paths.description ? sealDescription(card.description, keyring) : card.description,
  };
}

/** Decrypts every encrypted value; one that can't be decrypted becomes null and is reported. */
export function openCard(
  card: SensitiveCardData,
  onError: (error: unknown) => void,
  keyring?: Keyring,
): SensitiveCardData {
  const open = (value: Json) => {
    try {
      return openValue(value, keyring);
    } catch (error) {
      onError(error);
      return null;
    }
  };
  let description = card.description;
  try {
    description = openDescription(card.description, keyring);
  } catch (error) {
    onError(error);
    description = null;
  }
  const customData = card.customData
    ? (mapEnvelopes(card.customData, open) as CustomData)
    : card.customData;
  return { customData, description };
}

/** customData with every encrypted value removed. */
export function stripEnvelopes(customData: CustomData | null): CustomData | null {
  return customData ? (mapEnvelopes(customData, () => undefined) as CustomData) : null;
}

/** Removes the sensitive values (for users who may not see them). */
export function redactCard(paths: SensitivePaths, card: SensitiveCardData): SensitiveCardData {
  const customData = stripEnvelopes(card.customData);
  if (customData) {
    for (const section of paths.sections) delete customData[section];
    for (const { section, field } of paths.fields) {
      const values = asRecord(customData[section]);
      if (values && field in values) {
        const { [field]: _removed, ...rest } = values;
        customData[section] = rest;
      }
    }
    for (const { section, field } of paths.entryFields) {
      const entries: unknown = customData[section];
      if (!Array.isArray(entries)) continue;
      customData[section] = (entries as unknown[]).map((entry) => {
        const values = asRecord(entry);
        if (!values || !(field in values)) return entry;
        const { [field]: _removed, ...rest } = values;
        return rest;
      });
    }
  }
  return {
    customData,
    description: paths.description || isSealedDescription(card.description) ? "" : card.description,
  };
}

/**
 * A write by someone who may not see sensitive data: their customData with the
 * stored sensitive values put back (they never had them). A timeseries section
 * with sensitive entry fields is kept as stored, since entries have no ids to
 * match. The description stays as stored when it's sensitive.
 */
export function keepProtected(
  paths: SensitivePaths,
  existing: SensitiveCardData,
  incoming: { customData?: CustomData | null; description?: string },
): { customData?: CustomData | null; description?: string } {
  const result: { customData?: CustomData | null; description?: string } = { ...incoming };
  if (paths.description) delete result.description;
  if (incoming.customData === undefined) return result;

  const stored = existing.customData ?? {};
  const data: CustomData = { ...(incoming.customData ?? {}) };
  const restore = (section: string) => {
    if (section in stored) data[section] = stored[section];
    else delete data[section];
  };

  for (const section of paths.sections) restore(section);
  for (const { section } of paths.entryFields) restore(section);
  for (const { section, field } of paths.fields) {
    const storedValues = asRecord(stored[section]);
    const values = { ...(asRecord(data[section]) ?? {}) };
    if (storedValues && field in storedValues) values[field] = storedValues[field];
    else delete values[field];
    data[section] = values;
  }
  result.customData = data;
  return result;
}
