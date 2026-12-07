// Coraggio: keeps contact data out of the request logs (docs/privacy.md). Contact
// fields (customData), notes (description) and imported CSVs can hold sensitive
// data, which is encrypted in the database and must not appear in plain text.
const REDACTED_KEYS = new Set(["customData", "description", "csv"]);
const MAX_DEPTH = 6;

/** A request's input as it may be logged: contact data replaced by "[redacted]". */
export function redactLogInput(input: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH || !input || typeof input !== "object") return input;
  if (Array.isArray(input)) return input.map((item) => redactLogInput(item, depth + 1));
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [
      key,
      REDACTED_KEYS.has(key) && value !== null && value !== undefined && value !== ""
        ? "[redacted]"
        : redactLogInput(value, depth + 1),
    ]),
  );
}
