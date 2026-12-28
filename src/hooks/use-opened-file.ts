import { useLayoutEffect, useRef, useState } from "react"

const underTopBar = 56

/**
 * Which attachment stands in the place of the memo. It starts at its top, and
 * the memo comes back where someone left it.
 */
export function useOpenedFile<T extends { id: string }>(files: T[]) {
  const [id, setId] = useState<string | null>(null)
  // It can be gone, such as in another version.
  const file = files.find((one) => one.id === id) ?? null
  const place = useRef<HTMLDivElement>(null)
  const leftAt = useRef(0)
  const shown = useRef<string | null>(null)
  const next = file?.id ?? null

  useLayoutEffect(() => {
    if (shown.current === next) return
    shown.current = next
    if (next) {
      const top = place.current?.getBoundingClientRect().top ?? underTopBar
      if (top < underTopBar) window.scrollBy(0, top - underTopBar)
    } else {
      window.scrollTo(0, leftAt.current)
    }
  }, [next])

  function open(chosen: string | null) {
    if (!file) leftAt.current = window.scrollY
    setId(chosen)
  }

  return { file, open, place }
}
