import { createContext, use, useEffect, useRef } from "react"

/** Closes the drawer behind "…" on a phone. Empty outside of it. */
export const CloseMore = createContext<(() => void) | null>(null)

/** For what a button in that drawer does: the drawer closes once it ends. */
export function useCloseMoreAfter(isGoing: boolean) {
  const close = use(CloseMore)
  const wasGoing = useRef(false)
  const latest = useRef(close)

  useEffect(() => {
    latest.current = close
    if (wasGoing.current && !isGoing) close?.()
    wasGoing.current = isGoing
  }, [isGoing, close])

  // Some buttons go away with what they did, such as cancelling a memo.
  useEffect(
    () => () => {
      if (wasGoing.current) latest.current?.()
    },
    []
  )
}
