import { useState } from "react"
import {
  keepPreviousData,
  useQuery,
  type QueryKey,
  type UseQueryOptions,
} from "@tanstack/react-query"

/**
 * A list that leaves out its oldest rows, until someone asks for them or looks
 * for something, because a search has to find everything.
 */
export function useOlder<Data, Key extends QueryKey>(
  query: (isAll: boolean) => UseQueryOptions<Data, Error, Data, Key>,
  isSearching: boolean,
  /** Whether the answer says that older rows were left out. */
  hasOlder: (data: Data) => boolean
) {
  const [isAsked, setIsAsked] = useState(false)
  const result = useQuery({
    ...query(isAsked || isSearching),
    // What is there already stays while the rest loads.
    placeholderData: keepPreviousData,
  })

  return {
    ...result,
    /** For `DataTable`. */
    older: {
      hasMore: result.data !== undefined && hasOlder(result.data),
      isLoading: result.isPlaceholderData,
      show: () => setIsAsked(true),
    },
  }
}
