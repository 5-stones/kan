import { t } from "@lingui/core/macro";
import { HiLockClosed } from "react-icons/hi2";

/** Shown in place of sensitive data to people who may not see it. */
export function SensitivePlaceholder({ className = "" }: { className?: string }) {
  return (
    <p
      className={`kan-sensitive-placeholder flex items-center gap-1.5 text-sm italic text-neutral-500 dark:text-dark-700 ${className}`}
    >
      <HiLockClosed className="h-3.5 w-3.5 shrink-0" />
      {t`Sensitive. Only the diocese team can see this.`}
    </p>
  );
}
