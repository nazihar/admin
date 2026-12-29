import { useEffect, useState } from "react"
import {
  useLocation,
  useNavigationType,
  useResolvedPath,
  useSearchParams,
} from "react-router"

import { noteWritten } from "@/hooks/use-page-drawer"

/**
 * Something that a page remembers in its address, such as the filters of its
 * list, so going back, reloading or a sent link still has it. A change takes
 * the place of the earlier value and adds nothing to the browser's history, so
 * the back button leaves the page. A drawer that opens over the page leaves it
 * as it is. For filters, use `useFilters`.
 */
export function useKept<T>(
  read: (address: URLSearchParams) => T,
  /** Under which names. Null leaves one out, as at the start. */
  write: (value: T) => Record<string, string | null>
): [T, (value: T) => void] {
  const [address, setAddress] = useSearchParams()
  // The address follows a moment later, which is too late for typing.
  const [value, setValue] = useState(() => read(address))

  // A link to the same page, such as in the menu, starts with its own address.
  // What the page writes, and a drawer that closes, only replace the address.
  const { key, pathname, state } = useLocation()
  const isOpen = useResolvedPath("").pathname === pathname
  const isReplaced = useNavigationType() === "REPLACE"
  const [seen, setSeen] = useState(key)
  if (key !== seen && isOpen) {
    setSeen(key)
    if (!isReplaced || state?.isChosenInDrawer) setValue(read(address))
  }

  const wanted = Object.entries(write(value))
  const isWritten = wanted.every(([name, text]) => address.get(name) === text)
  useEffect(() => {
    if (!isOpen || isWritten) return
    setAddress(
      (earlier) => {
        const changed = new URLSearchParams(earlier)
        for (const [name, text] of wanted) {
          if (text === null) changed.delete(name)
          else changed.set(name, text)
        }
        return changed
      },
      { replace: true }
    )
    noteWritten()
  })

  return [value, setValue]
}
