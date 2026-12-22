import { api } from "~/utils/api";

/**
 * Sorts labels for pickers and filters: the built-in template's labels first, in
 * the order of `templates/coraggio.yml` (matched by name, ignoring case), then
 * the board's own labels alphabetically. Boards store no label order.
 */
export function useLabelOrder() {
  const { data } = api.coraggio.boards.builtInTemplate.useQuery(undefined, {
    staleTime: Infinity,
  });
  const rank = new Map(
    (data?.labels ?? []).map((name, index) => [name.trim().toLowerCase(), index]),
  );

  return <T>(items: T[], getName: (item: T) => string): T[] =>
    [...items].sort((a, b) => {
      const nameA = getName(a);
      const nameB = getName(b);
      const rankA = rank.get(nameA.trim().toLowerCase()) ?? Infinity;
      const rankB = rank.get(nameB.trim().toLowerCase()) ?? Infinity;
      if (rankA !== rankB) return rankA - rankB;
      return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
    });
}
