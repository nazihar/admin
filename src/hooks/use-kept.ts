import { useState } from "react"
import { useLocation, useNavigationType, useSearchParams } from "react-router"

/**
 * Something that a page of tasks remembers behind a task, such as a filter. It
 * is kept in the address, so going back, reloading or a sent link still has it.
 * Each name also has to be in `kept` in `use-tasks-place.ts`.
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
  // What this page writes itself only replaces the address.
  const { key } = useLocation()
  const isReplaced = useNavigationType() === "REPLACE"
  const [seen, setSeen] = useState(key)
  if (key !== seen) {
    setSeen(key)
    if (!isReplaced) setValue(read(address))
  }

  function change(next: T) {
    setValue(next)
    setAddress(
      (earlier) => {
        const changed = new URLSearchParams(earlier)
        for (const [name, text] of Object.entries(write(next))) {
          if (text === null) changed.delete(name)
          else changed.set(name, text)
        }
        return changed
      },
      { replace: true }
    )
  }

  return [value, change]
}
