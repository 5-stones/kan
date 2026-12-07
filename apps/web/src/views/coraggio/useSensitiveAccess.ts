import { api } from "~/utils/api";

/**
 * Whether the user may see the workspace's sensitive (encrypted) contact data:
 * the diocese team can, NSPV admins and guests can't. The server leaves the
 * data out for them either way; this only picks what the UI shows in its place.
 * True while loading (nothing to hide yet: the server already left it out).
 */
export function useCanViewSensitive(workspacePublicId: string | undefined) {
  const { data } = api.coraggio.contacts.sensitiveAccess.useQuery(
    { workspacePublicId: workspacePublicId ?? "" },
    { enabled: !!workspacePublicId && workspacePublicId.length >= 12, staleTime: 5 * 60_000 },
  );
  return data?.canView ?? true;
}
