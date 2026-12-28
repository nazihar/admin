import type { QueryClient, QueryKey } from "@tanstack/react-query"

// Small changes show at once and are saved in the background. If that fails,
// only what was changed goes back, so other changes stay.

type Item = { id: string | number }

/** Puts one thing back as it was: changed, removed, or not there yet. */
export function putBack<T extends Item>(
  now: T[],
  before: T[],
  id: T["id"]
): T[] {
  const place = before.findIndex((one) => one.id === id)
  if (place < 0) return now.filter((one) => one.id !== id)
  const old = before[place]
  return now.some((one) => one.id === id)
    ? now.map((one) => (one.id === id ? old : one))
    : now.toSpliced(place, 0, old)
}

export type Undo = () => void

/** Changes what is loaded already, and answers how to take that back. */
export async function showAtOnce<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  change: (data: T) => T,
  undo: (now: T, before: T) => T
): Promise<Undo> {
  // What loads for the first time comes from the server anyway.
  if (queryClient.getQueryData<T>(queryKey) === undefined) return () => {}
  // An answer from before the change would hide it again.
  await queryClient.cancelQueries({ queryKey, exact: true })
  const before = queryClient.getQueryData<T>(queryKey)
  if (before === undefined) return () => {}
  queryClient.setQueryData<T>(queryKey, change(before))
  return () =>
    queryClient.setQueryData<T>(queryKey, (now) => now && undo(now, before))
}
