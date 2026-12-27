import { useLayoutEffect, useRef } from "react"
import { useLocation, useNavigationType } from "react-router"

const storedAs = "scroll-positions"

/** How far down each entry of the browser's history was, by key and page. */
const positions = new Map<string, number>(
  JSON.parse(sessionStorage.getItem(storedAs) ?? "[]") as [string, number][]
)

/** Reloaded, or come back from another site. Not a new address or link. */
function isReturning() {
  const [load] = performance.getEntriesByType("navigation")
  return (load as PerformanceNavigationTiming | undefined)?.type !== "navigate"
}

/** What people do to scroll or use the page themselves. */
const ownMoves = ["wheel", "touchstart", "pointerdown", "keydown"]

/** Scrolls there, and waits for what is still loading if it can't yet. */
function scrollWhenPossible(top: number) {
  let isWaiting = true
  const observer = new ResizeObserver(attempt)
  function stop() {
    isWaiting = false
    observer.disconnect()
    for (const move of ownMoves) window.removeEventListener(move, stop)
  }
  function attempt() {
    window.scrollTo({ top, behavior: "instant" })
    // Browsers can round it.
    if (Math.abs(window.scrollY - top) <= 1) stop()
  }

  attempt()
  if (isWaiting) {
    observer.observe(document.body)
    for (const move of ownMoves) window.addEventListener(move, stop)
  }
  return { isWaiting: () => isWaiting, stop }
}

/**
 * Starts another page at the top. Going back or reloading returns to where
 * someone was. A drawer, tab or filter leaves the page where it is, because
 * `page` stays the same.
 */
export function usePageScroll(page: string | undefined) {
  const { key } = useLocation()
  const type = useNavigationType()
  const shown = useRef<{ key: string; page: string | undefined }>(null)

  useLayoutEffect(() => {
    window.history.scrollRestoration = "manual"
    const save = () =>
      sessionStorage.setItem(storedAs, JSON.stringify([...positions]))
    window.addEventListener("pagehide", save)
    return () => window.removeEventListener("pagehide", save)
  }, [])

  useLayoutEffect(() => {
    const before = shown.current
    // The first page of every visit has the same key, "default".
    const entry = `${key} ${page}`
    shown.current = { key, page }
    const isSamePage =
      before !== null && before.key !== key && before.page === page
    const isBack = type === "POP" && (before !== null || isReturning())
    if (isSamePage) positions.set(entry, window.scrollY)
    else if (!isBack) positions.set(entry, 0)

    const scroll = isSamePage
      ? null
      : scrollWhenPossible(positions.get(entry) ?? 0)
    const remember = () => {
      if (!scroll?.isWaiting()) positions.set(entry, window.scrollY)
    }
    window.addEventListener("scroll", remember, { passive: true })
    return () => {
      scroll?.stop()
      window.removeEventListener("scroll", remember)
    }
  }, [key, page, type])
}
