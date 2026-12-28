import { useCallback } from "react"

const underTopBar = 56
const gap = 16
const leastRoom = 320

/**
 * For what stays beside a long page. It ends at the bottom of the screen, also
 * while the top of the page is still in sight above it.
 */
export const useRoomBelow = () =>
  useCallback((side: HTMLElement | null) => {
    if (!side) return
    const fit = () => {
      const top = Math.max(side.getBoundingClientRect().top, underTopBar)
      const room = Math.max(window.innerHeight - top - gap, leastRoom)
      side.style.maxHeight = `${Math.round(room)}px`
    }
    fit()
    // Such as when a message above it comes or goes.
    const watcher = new ResizeObserver(fit)
    watcher.observe(document.body)
    window.addEventListener("scroll", fit, { passive: true })
    window.addEventListener("resize", fit)
    return () => {
      watcher.disconnect()
      window.removeEventListener("scroll", fit)
      window.removeEventListener("resize", fit)
    }
  }, [])
