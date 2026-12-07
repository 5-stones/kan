import { usePermissions } from "~/hooks/usePermissions";
import { api } from "~/utils/api";

/**
 * Whether the current user may rename/delete a label. Built-in labels (named like
 * a label of the built-in board template, ignoring case) are only editable by
 * users who can edit the board (NSPV admins); the server enforces the same rule.
 */
export function useEditableLabel() {
  const { canEditBoard } = usePermissions();
  const { data } = api.coraggio.boards.builtInTemplate.useQuery(undefined, {
    staleTime: Infinity,
  });
  const builtIn = new Set(
    (data?.labels ?? []).map((name) => name.trim().toLowerCase()),
  );

  return (name: string) =>
    canEditBoard || !builtIn.has(name.trim().toLowerCase());
}
