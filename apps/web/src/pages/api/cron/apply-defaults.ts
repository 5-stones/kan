// Coraggio: "Apply Coraggio defaults" on every diocese, for scripts (e.g. after a
// template or config change; scripts/apply-defaults.sh). Same bearer token as the cron.
import { timingSafeEqual } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";

import {
  applyCoraggioDefaultsToAll,
  getDefaultsActor,
} from "@kan/api/coraggio/defaults";
import { withApiLogging } from "@kan/api/utils/apiLogging";
import { createDrizzleClient } from "@kan/db/client";

function isAuthorized(req: NextApiRequest) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.authorization ?? "";
  if (!secret) return false;

  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const config = { maxDuration: 300 };

export default withApiLogging(
  async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
      return res.status(405).json({ message: "Method not allowed" });
    }
    if (!isAuthorized(req)) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const db = createDrizzleClient();
    // Labels and boards it adds are recorded as created by an NSPV admin
    const actor = await getDefaultsActor(db);
    if (!actor) {
      return res.status(500).json({
        message: "No NSPV admin (CORAGGIO_ADMIN_EMAILS) has an account to act as",
      });
    }

    const results = await applyCoraggioDefaultsToAll(db, actor.id);
    const failed = results.filter((result) => result.status === "failed").length;
    return res.status(failed ? 500 : 200).json({ results });
  },
);
