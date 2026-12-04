import { useRouter, useSearchParams } from "next/navigation";
import { t } from "@lingui/core/macro";
import { env } from "next-runtime-env";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { HiBars3, HiXMark } from "react-icons/hi2"; // coraggio
import {
  TbLayoutSidebarRightCollapse,
  TbLayoutSidebarRightExpand,
} from "react-icons/tb";

import { authClient } from "@kan/auth/client";

import { useClickOutside } from "~/hooks/useClickOutside";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace, WorkspaceProvider } from "~/providers/workspace";
import { api } from "~/utils/api";
import { ThemeInjector } from "~/components/ThemeInjector";
import { ChangePasswordFormConfirmation } from "~/views/settings/components/ChangePasswordConfirmation";
import AppLogo from "~/views/coraggio/AppLogo"; // coraggio
import { adminStartUrl } from "~/views/coraggio/adminApp"; // coraggio
import BillingGate from "~/views/coraggio/BillingGate"; // coraggio
import { useSyncDigestTimeZone } from "~/views/coraggio/useSyncDigestTimeZone"; // coraggio
import Button from "./Button";
import Modal from "./modal";
import SideNavigation from "./SideNavigation";

interface DashboardProps {
  children: React.ReactNode;
  rightPanel?: React.ReactNode;
  hasRightPanel?: boolean;
  // coraggio: off by default; the card page shows its panel inline on phones
  hasMobileRightPanel?: boolean;
}

export function getDashboardLayout(
  page: React.ReactElement,
  rightPanel?: React.ReactNode,
  hasRightPanel = false,
) {
  return (
    <WorkspaceProvider>
      <Dashboard rightPanel={rightPanel} hasRightPanel={hasRightPanel}>
        {page}
      </Dashboard>
    </WorkspaceProvider>
  );
}

export default function Dashboard({
  children,
  rightPanel,
  hasRightPanel = false,
  hasMobileRightPanel = false, // coraggio
}: DashboardProps) {
  const { resolvedTheme } = useTheme();
  const { openModal, closeModal, modalContentType } = useModal();
  const { availableWorkspaces, hasLoaded, workspace } = useWorkspace();
  const { showPopup } = usePopup();
  const router = useRouter();
  const searchParams = useSearchParams();

  const workspaceThemeId = workspace?.themeId as string | undefined;
  const { data: themeRecord } = api.theme.byId.useQuery(
    { id: workspaceThemeId! },
    { enabled: !!workspaceThemeId },
  );
  const { data: runtimeThemes } = api.theme.runtime.useQuery();

  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const { data: user, isLoading: userLoading } = api.user.getUser.useQuery(
    undefined,
    {
      enabled: !!session?.user,
    },
  );
  // coraggio: save the browser's time zone for the daily follow-up digest
  useSyncDigestTimeZone(!!session?.user);

  const [isSideNavOpen, setIsSideNavOpen] = useState(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);

  const sideNavRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const sideNavButtonRef = useRef<HTMLButtonElement>(null);
  const rightPanelButtonRef = useRef<HTMLButtonElement>(null);

  const toggleSideNav = () => {
    setIsSideNavOpen(!isSideNavOpen);
    if (!isSideNavOpen) {
      setIsRightPanelOpen(false);
    }
  };

  const closeSideNav = () => {
    setIsSideNavOpen(false);
  };

  const toggleRightPanel = () => {
    setIsRightPanelOpen(!isRightPanelOpen);
    if (!isRightPanelOpen) {
      setIsSideNavOpen(false);
    }
  };

  useClickOutside(sideNavRef, (event) => {
    if (sideNavButtonRef.current?.contains(event.target as Node)) {
      return;
    }
    if (isSideNavOpen) {
      setIsSideNavOpen(false);
    }
  });

  useClickOutside(rightPanelRef, (event) => {
    if (rightPanelButtonRef.current?.contains(event.target as Node)) {
      return;
    }
    if (isRightPanelOpen) {
      setIsRightPanelOpen(false);
    }
  });

  useEffect(() => {
    const partnerActivated = searchParams.get("partner_activated");
    const partnerError = searchParams.get("partner_error");

    if (partnerActivated) {
      showPopup({
        header: t`License activated`,
        message: t`Your license has been activated successfully.`,
        icon: "success",
      });
      const params = new URLSearchParams(searchParams.toString());
      params.delete("partner_activated");
      router.replace(`?${params.toString()}`);
    } else if (partnerError) {
      const messages: Record<string, string> = {
        invalid_license: t`That license key could not be found. Please contact support.`,
        license_inactive: t`Your license is not active. Please check your account.`,
        missing_license: t`No license key was provided. Please try activating again.`,
      };
      showPopup({
        header: t`License activation failed`,
        message:
          messages[partnerError] ??
          t`Something went wrong during license activation.`,
        icon: "error",
      });
      const params = new URLSearchParams(searchParams.toString());
      params.delete("partner_error");
      router.replace(`?${params.toString()}`);
    }
  }, [searchParams, showPopup, router]);

  useEffect(() => {
    if (hasLoaded && availableWorkspaces.length === 0) {
      // coraggio: no workspace yet (e.g. registered from the login page): the admin app's
      // sign-up or join request, instead of creating a workspace here
      const startUrl = adminStartUrl();
      if (startUrl) {
        window.location.assign(startUrl);
      } else if (env("NEXT_PUBLIC_KAN_ENV") === "cloud") {
        router.push(
          `/onboarding/select-plan?returnUrl=${encodeURIComponent(window.location.pathname)}`,
        );
      } else {
        openModal("NEW_WORKSPACE", undefined, undefined, false);
      }
    }
  }, [hasLoaded, availableWorkspaces.length, openModal, router]);

  useEffect(() => {
    const isCredentialsEnabled =
      env("NEXT_PUBLIC_ALLOW_CREDENTIALS")?.toLowerCase() === "true";

    if (
      !userLoading &&
      user &&
      isCredentialsEnabled &&
      user.hasMagicLinkAccount &&
      !user.hasPassword &&
      !sessionStorage.getItem("set_password_prompted")
    ) {
      sessionStorage.setItem("set_password_prompted", "1");
      openModal("SET_PASSWORD_PROMPT");
    }
  }, [user, userLoading, openModal]);

  const isDarkMode = resolvedTheme === "dark";

  return (
    <>
      <ThemeInjector
        themeId={workspace?.themeId as string | undefined}
        extraBuiltInThemes={runtimeThemes as Record<string, any> | undefined}
        themeCss={themeRecord?.css}
        themeImports={themeRecord?.imports}
        themeVariables={themeRecord?.variables as Record<string, any> | null}
        workspaceOverrides={workspace?.themeOverrides}
      />
      <style jsx global>{`
        html {
          height: 100vh;
          overflow: hidden;
          min-width: 320px;
          background-color: ${!isDarkMode ? "hsl(0deg 0% 97.3%)" : "#1c1c1c"};
        }
      `}</style>
      <div className="dashboard relative flex h-screen flex-col bg-light-50 dark:bg-dark-50 md:bg-light-100 md:p-3 md:dark:bg-dark-100">
        {/* Mobile Header */}
        {/* coraggio: logo on the left, menu (hamburger) on the right */}
        <div className="dashboard-mobile-header flex h-16 items-center justify-between border-b border-light-300 bg-light-50 px-3 dark:border-dark-300 dark:bg-dark-50 md:hidden">
          <AppLogo className="dashboard-mobile-logo" />
          <button
            ref={sideNavButtonRef}
            onClick={toggleSideNav}
            className="dashboard-mobile-menu-button rounded p-1.5 transition-all hover:bg-light-200 dark:hover:bg-dark-100"
            aria-label={isSideNavOpen ? t`Close menu` : t`Open menu`}
          >
            {isSideNavOpen ? (
              <HiXMark size={30} className="text-light-900 dark:text-dark-900" />
            ) : (
              <HiBars3 size={30} className="text-light-900 dark:text-dark-900" />
            )}
          </button>

          {hasMobileRightPanel && (
            <button
              ref={rightPanelButtonRef}
              onClick={toggleRightPanel}
              className="rounded p-1.5 transition-all hover:bg-light-200 dark:hover:bg-dark-100"
            >
              {isRightPanelOpen ? (
                <TbLayoutSidebarRightCollapse
                  size={20}
                  className="text-light-900 dark:text-dark-900"
                />
              ) : (
                <TbLayoutSidebarRightExpand
                  size={20}
                  className="text-light-900 dark:text-dark-900"
                />
              )}
            </button>
          )}
        </div>

        {/* coraggio: taller mobile header (h-16); the menu slides in from the right, full width */}
        <div className="dashboard-body flex h-[calc(100dvh-5.5rem)] min-h-0 w-full md:h-[calc(100dvh-1.5rem)]">
          <div
            ref={sideNavRef}
            className={`fixed right-0 top-16 z-40 h-[calc(100dvh-4rem)] w-screen transform transition-transform duration-300 ease-in-out md:relative md:top-0 md:h-full md:w-auto md:translate-x-0 ${isSideNavOpen ? "translate-x-0" : "translate-x-full md:translate-x-0"} `}
          >
            <SideNavigation
              user={{
                displayName: user?.name ?? session?.user.name,
                email: user?.email ?? session?.user.email ?? "",
                image: user?.image ?? undefined,
              }}
              isLoading={sessionLoading || userLoading}
              onCloseSideNav={closeSideNav}
            />
          </div>

          <div className="dashboard-frame relative h-full min-h-0 w-full overflow-hidden md:rounded-lg md:border md:border-light-300 md:bg-light-50 md:dark:border-dark-300 md:dark:bg-dark-50">
            <div
              id="dashboard-content"
              className="relative flex h-full min-h-0 w-full overflow-hidden bg-background dark:bg-backgroundDark"
            >
              {/* coraggio: billing banner / "payment is due" block */}
              <BillingGate>{children}</BillingGate>

              {/* Mobile Right Panel */}
              {hasMobileRightPanel && rightPanel && (
                <div
                  ref={rightPanelRef}
                  className={`fixed right-0 top-12 z-40 h-[calc(100dvh-3rem)] w-80 transform border-l border-light-300 bg-light-200 transition-transform duration-300 ease-in-out dark:border-dark-300 dark:bg-dark-100 md:hidden ${
                    isRightPanelOpen ? "translate-x-0" : "translate-x-full"
                  }`}
                >
                  <div className="h-full">{rightPanel}</div>
                </div>
              )}

              {/* Desktop Right Panel */}
              {hasRightPanel && rightPanel && (
                <div className="hidden md:block">{rightPanel}</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <Modal
        modalSize="sm"
        isVisible={modalContentType === "SET_PASSWORD_PROMPT"}
      >
        {user?.hasPassword ? (
          <div className="p-5">
            <h2 className="pb-4 text-base font-medium dark:text-white">{t`Password already set`}</h2>
            <p className="mb-6 text-sm text-light-900">
              {t`Your account already has a password. You can change it from your account settings.`}
            </p>
            <Button
              variant="secondary"
              onClick={closeModal}
              fullWidth
              size="lg"
            >
              {t`Close`}
            </Button>
          </div>
        ) : (
          <ChangePasswordFormConfirmation hasPassword={false} />
        )}
      </Modal>
    </>
  );
}
