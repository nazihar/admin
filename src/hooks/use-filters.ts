import { useKept } from "@/hooks/use-kept"
import {
  emptyOf,
  hasFilters,
  readFilters,
  writeFilters,
  type FiltersOf,
  type Rules,
} from "@/lib/address-filters"

/** The search and filters of a list. Every list keeps them in its address. */
export function useFilters<List extends Rules>(rules: List) {
  const [filters, setFilters] = useKept<FiltersOf<List>>(
    (address) => readFilters(rules, address),
    (value) => writeFilters(rules, value)
  )

  return {
    filters,
    change: (changes: Partial<FiltersOf<List>>) =>
      setFilters({ ...filters, ...changes }),
    isFiltered: hasFilters(rules, filters),
    /** Clears the search and every filter. */
    reset: () => setFilters(emptyOf(rules)),
  }
}
