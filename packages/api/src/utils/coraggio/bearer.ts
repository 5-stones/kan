import { timingSafeEqual } from "crypto";

/**
 * Whether an Authorization header is `Bearer <secret>`, compared in constant time.
 * Always false when the secret isn't configured. For machine-to-machine routes
 * (cron, provision API).
 */
export function isBearerAuthorized(
  authorization: string | undefined,
  secret: string | undefined,
) {
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
