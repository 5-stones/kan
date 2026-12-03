// Coraggio: follow-up digest and overdue emails, triggered hourly by a scheduler (k8s CronJob).
import type { NextApiRequest, NextApiResponse } from "next";
import { env } from "next-runtime-env";

import { isBearerAuthorized } from "@kan/api/coraggio/bearer";
import { sendFollowUpReminders } from "@kan/api/coraggio/reminders";
import { withApiLogging } from "@kan/api/utils/apiLogging";
import { createDrizzleClient } from "@kan/db/client";

export default withApiLogging(
  async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
      return res.status(405).json({ message: "Method not allowed" });
    }
    if (
      !isBearerAuthorized(req.headers.authorization, process.env.CRON_SECRET)
    ) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Not createNextApiContext: its session lookup treats the bearer token as an API key
    const db = createDrizzleClient();
    const stats = await sendFollowUpReminders({
      db,
      baseUrl: env("NEXT_PUBLIC_BASE_URL") ?? "",
    });

    return res.status(200).json(stats);
  },
);
