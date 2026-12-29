import { useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useLocation } from "react-router"

import { requestsQuery } from "@/lib/api"
import type { MenuGroup } from "@/lib/menu"
import { waitingTasksQuery } from "@/lib/task-api"

/**
 * How many wait behind a link of the menu, by its address. The menu is always
 * there, so it asks again on another page and when someone comes back, if what
 * it has is older than a minute.
 */
export function useWaitingCounts(
  groups: MenuGroup[]
): Record<string, number | undefined> {
  const has = (place: string) =>
    groups.some(({ links }) => links.some(({ to }) => to === place))
  const { data: tasks } = useQuery({
    ...waitingTasksQuery,
    refetchOnWindowFocus: true,
    enabled: has("/tasks"),
  })
  const { data: requests } = useQuery({
    ...requestsQuery,
    refetchOnWindowFocus: true,
    enabled: has("/approvals"),
  })

  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  useEffect(() => {
    for (const { queryKey } of [waitingTasksQuery, requestsQuery]) {
      void queryClient.refetchQueries({ queryKey, type: "active", stale: true })
    }
  }, [pathname, queryClient])

  return {
    "/tasks": tasks?.length,
    "/approvals": requests?.toDecide.length,
  }
}

/** For screen readers, on a link with something waiting behind it. */
export const nameWithCount = (label: string, count = 0) =>
  count > 0 ? `${label}, ${count} waiting` : undefined

/** Keeps a large number as narrow as its badge. */
export const shortCount = (count: number) => (count > 99 ? "99+" : count)
