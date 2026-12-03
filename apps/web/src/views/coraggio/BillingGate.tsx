import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { env } from "next-runtime-env";

import { useWorkspace } from "~/providers/workspace";
import { api } from "~/utils/api";

const formatDate = (date: Date) =>
  date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

/**
 * Wraps the dashboard content (components/Dashboard.tsx): a banner while a trial or a lapsed
 * subscription is about to end, and a "payment is due" page instead of the content once it
 * has (the sidebar stays usable). NSPV admins see a banner instead of the block. Both link to
 * the admin app's billing page. Workspaces without a billing status are never restricted.
 */
export default function BillingGate({ children }: { children: ReactNode }) {
  const { workspace } = useWorkspace();
  const { data } = api.coraggio.billing.status.useQuery(
    { workspacePublicId: workspace.publicId },
    { enabled: !!workspace.publicId, staleTime: 5 * 60 * 1000 },
  );

  const content = (
    <div className="h-full w-full overflow-y-auto">{children}</div>
  );
  if (!data || data.state === "none" || data.state === "ok") return content;

  const adminUrl = env("NEXT_PUBLIC_CORAGGIO_ADMIN_URL")?.replace(/\/$/, "");
  const billingUrl = adminUrl
    ? `${adminUrl}/billing/${workspace.publicId}`
    : undefined;
  const endDate = data.endsAt ? formatDate(new Date(data.endsAt)) : undefined;
  const trial = data.status === "trialing";

  if (data.state === "expired" && !data.exempt) {
    return (
      <div className="coraggio-billing-due flex h-full w-full items-center justify-center overflow-y-auto px-6 py-16">
        <div className="w-full max-w-[36rem] rounded-lg bg-[#27231e] px-8 py-12 text-center text-white sm:px-14">
          <h1 className="mb-4 font-[Altivo,system-ui,sans-serif] text-3xl font-bold">
            {t`Payment is due`}
          </h1>
          <p className="mb-2 text-lg text-[#c6c5c3]">
            {endDate
              ? `${trial ? t`Your free trial ended on` : t`Your coragg.io subscription ended on`} ${endDate}.`
              : t`Your coragg.io subscription has lapsed.`}
          </p>
          <p className="mb-10 text-[#c6c5c3]">
            {t`Renew to keep using coragg.io. Your contacts are safe and will be here when you do.`}
          </p>
          {billingUrl && (
            <a
              href={billingUrl}
              className="inline-flex h-[3.125rem] items-center rounded-full bg-[#eecd5c] px-10 font-semibold uppercase tracking-[0.2em] text-[#1d1912] hover:bg-[#f3d977]"
            >
              {t`Renew`}
            </a>
          )}
        </div>
      </div>
    );
  }

  let message: string;
  if (data.state === "expired") {
    message = t`This diocese's subscription has lapsed. Its users are blocked; NSPV admins aren't.`;
  } else if (trial) {
    message = endDate
      ? `${t`Your free trial ends on`} ${endDate}.`
      : t`Your free trial ends soon.`;
  } else {
    message = endDate
      ? `${t`Your coragg.io subscription needs payment by`} ${endDate}.`
      : t`Your coragg.io subscription needs payment.`;
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="coraggio-billing-banner flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-[#eecd5c]/40 bg-[#27231e] px-4 py-2.5 text-center text-sm text-white">
        <span>{message}</span>
        {billingUrl && (
          <a
            href={billingUrl}
            className="font-semibold text-[#eecd5c] hover:underline"
          >
            {trial && data.state !== "expired"
              ? t`Choose a plan`
              : t`Go to billing`}
          </a>
        )}
      </div>
      <div className="min-h-0 w-full flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
