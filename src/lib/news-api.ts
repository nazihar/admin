import { useEffect, useRef } from "react"
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useLocation } from "react-router"

import { request, withOlder } from "@/lib/api"
import { showAtOnce } from "@/lib/at-once"
import type {
  EmailWay,
  NewsKind,
  NewsList,
  NotificationSettings,
  OwnNotifications,
} from "../../shared/notifications"

const newsKey = "news"
const minute = 60_000

/** For the bell. It asks again when someone comes back, never by itself. */
export const newsQuery = queryOptions({
  queryKey: [newsKey, "tray"],
  queryFn: () => request<NewsList>("/news"),
  refetchOnWindowFocus: true,
})

export const allNewsQuery = queryOptions({
  queryKey: [newsKey, "all"],
  queryFn: () => request<NewsList>(withOlder("/news", true)),
})

/** News that is read: what leads to a page, or all of it. */
type Read = { path: string } | { all: true }

const withRead = (list: NewsList, read: Read): NewsList => {
  const isRead = ({ path }: { path: string }) =>
    "all" in read || path === read.path
  const news = list.news.map((one) =>
    one.isNew && isRead(one) ? { ...one, isNew: false } : one
  )
  const left =
    "all" in read
      ? 0
      : list.unread - list.news.filter((one) => one.isNew && isRead(one)).length
  return { unread: Math.max(left, 0), news }
}

/** Shows at once, like everything else that is marked as read. */
export function useReadNews() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (read: Read) => request<void>("/news/read", "POST", read),
    onMutate: (read) =>
      Promise.all(
        [newsQuery.queryKey, allNewsQuery.queryKey].map((queryKey) =>
          showAtOnce<NewsList>(
            queryClient,
            queryKey,
            (list) => withRead(list, read),
            (_, before) => before
          )
        )
      ),
    onError: (_error, _read, undo) => undo?.forEach((one) => one()),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [newsKey] }),
  })
}

/**
 * The news of the bell. Opening what it is about marks it as read, also when
 * someone gets there in another way. Another page asks for new ones, at most
 * once a minute, so the database can still sleep.
 */
export function useNews() {
  const { pathname } = useLocation()
  const { data, dataUpdatedAt, refetch } = useQuery(newsQuery)
  const { mutate } = useReadNews()

  const isAboutPage = data?.news.some(
    ({ isNew, path }) => isNew && path === pathname
  )
  useEffect(() => {
    if (isAboutPage) mutate({ path: pathname })
  }, [isAboutPage, pathname, mutate])

  // Pages that someone opened and left while the first news was on its way.
  const opened = useRef(new Set<string>())
  useEffect(() => {
    if (!data) opened.current.add(pathname)
    else {
      const early = opened.current
      opened.current = new Set()
      for (const path of early) {
        if (
          path !== pathname &&
          data.news.some((one) => one.isNew && one.path === path)
        )
          mutate({ path })
      }
    }
  }, [data, pathname, mutate])

  useEffect(() => {
    if (dataUpdatedAt > 0 && Date.now() - dataUpdatedAt > minute) void refetch()
    // Only another page asks again, not the answer itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  return data
}

export const ownNotificationsQuery = queryOptions({
  queryKey: ["own-notifications"],
  queryFn: () => request<OwnNotifications>("/own-notifications"),
})

export function useChangeOwnNotifications() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (wanted: OwnNotifications) =>
      request<void>("/own-notifications", "PUT", wanted),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ownNotificationsQuery.queryKey,
      }),
  })
}

export const notificationSettingsQuery = queryOptions({
  queryKey: ["notification-settings"],
  queryFn: () => request<NotificationSettings>("/notification-settings"),
})

export type NotificationChange =
  | { kind: NewsKind; way: EmailWay }
  | { reminderDays: number; emailsNotices: boolean }

export function useChangeNotificationSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: NotificationChange) =>
      request<void>("/notification-settings", "PATCH", change),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: notificationSettingsQuery.queryKey,
      }),
  })
}
