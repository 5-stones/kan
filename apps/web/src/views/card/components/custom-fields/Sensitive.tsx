import { t } from "@lingui/core/macro";
import { HiLockClosed } from "react-icons/hi2";

/** Lock shown next to the title of a sensitive (encrypted) field or section. */
export function SensitiveIcon({ className = "" }: { className?: string }) {
  const label = t`Encrypted · visible to the diocese team only`;
  return (
    <span
      className={`kan-sensitive-icon inline-flex shrink-0 text-neutral-400 dark:text-dark-700 ${className}`}
      title={label}
      aria-label={label}
      role="img"
    >
      <HiLockClosed className="h-3.5 w-3.5" />
    </span>
  );
}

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
