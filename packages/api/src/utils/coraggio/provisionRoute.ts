// Coraggio: shared wrapper for the provision API routes (apps/web/src/pages/api/coraggio/provision).
import type { NextApiRequest, NextApiResponse } from "next";
import { ZodError } from "zod";

import type { dbClient } from "@kan/db/client";
import { createDrizzleClient } from "@kan/db/client";
import { createLogger } from "@kan/logger";

import { withApiLogging } from "../apiLogging";
import { isBearerAuthorized } from "./bearer";
import { ProvisionError } from "./provision";

const log = createLogger("coraggio-provision");

type Handler = (args: {
  req: NextApiRequest;
  db: dbClient;
}) => Promise<{ status?: number; body: unknown }>;

/**
 * Wraps a provision route: bearer auth (`CORAGGIO_PROVISION_SECRET`), one handler per HTTP
 * method, JSON responses, and errors mapped to status codes (validation 400, ProvisionError's own).
 */
export function provisionRoute(
  handlers: Partial<Record<"GET" | "POST" | "PATCH", Handler>>,
) {
  return withApiLogging(async (req: NextApiRequest, res: NextApiResponse) => {
    if (
      !isBearerAuthorized(
        req.headers.authorization,
        process.env.CORAGGIO_PROVISION_SECRET,
      )
    ) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const handler = handlers[req.method as keyof typeof handlers];
    if (!handler) {
      res.setHeader("Allow", Object.keys(handlers).join(", "));
      return res.status(405).json({ message: "Method not allowed" });
    }

    try {
      // Not createNextApiContext: its session lookup treats the bearer token as an API key
      const { status = 200, body } = await handler({
        req,
        db: createDrizzleClient(),
      });
      return res.status(status).json(body);
    } catch (error) {
      if (error instanceof ZodError) {
        return res
          .status(400)
          .json({ message: "Invalid request", issues: error.issues });
      }
      if (error instanceof ProvisionError) {
        if (error.status >= 500) log.error({ err: error }, error.message);
        return res.status(error.status).json({ message: error.message });
      }
      throw error;
    }
  });
}

/** A single string query parameter (Next.js gives string | string[] | undefined). */
export function queryParam(req: NextApiRequest, name: string) {
  const value = req.query[name];
  return typeof value === "string" ? value : undefined;
}
