import { t } from "@lingui/core/macro";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { HiOutlineArrowUpTray } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { usePermissions } from "~/hooks/usePermissions";
import { ImportContactsModal } from "./ImportContactsModal";
import { useBoardsNav } from "./useBoardsNav";

/** Sidebar action that opens the CSV contact import (into the pipeline). */
export default function SidebarImportButton({
  isCollapsed = false,
}: {
  isCollapsed?: boolean;
}) {
  const { main } = useBoardsNav();
  const { canCreateCard } = usePermissions();
  const [isOpen, setIsOpen] = useState(false);
  const router = useRouter();
  const canImport = !!main && canCreateCard;

  // ?import=1 (the admin app's welcome screen): open once, then drop it from the URL
  useEffect(() => {
    if (!router.isReady || router.query.import !== "1" || !canImport) return;
    setIsOpen(true);
    const { import: _import, ...query } = router.query;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true });
  }, [router, canImport]);

  if (!canImport) return null;

  const name = t`Import contacts`;

  return (
    <li className="sidebar-nav-item sidebar-nav-item-import">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        title={isCollapsed ? name : undefined}
        className={twMerge(
          "sidebar-nav-link sidebar-nav-link-import group flex h-[34px] w-full items-center rounded-md p-1.5 text-sm font-normal leading-6 text-neutral-600 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000",
          isCollapsed ? "md:justify-center" : "justify-between",
        )}
      >
        <div
          className={twMerge(
            "flex items-center",
            isCollapsed
              ? "justify-start gap-x-3 md:justify-center md:gap-x-0"
              : "gap-x-3",
          )}
        >
          <div className="flex w-5 items-center justify-center">
            <HiOutlineArrowUpTray className="h-[18px] w-[18px] text-light-1000 dark:text-dark-1000" />
          </div>
          <span className={twMerge(isCollapsed && "md:hidden")}>{name}</span>
        </div>
      </button>
      <ImportContactsModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </li>
  );
}
