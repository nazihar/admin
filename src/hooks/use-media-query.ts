import { useCallback, useSyncExternalStore } from "react"

/** Right from the first time something is shown, unlike an effect. */
export function useMediaQuery(query: string): boolean {
  const listen = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", onChange)
      return () => media.removeEventListener("change", onChange)
    },
    [query]
  )
  return useSyncExternalStore(listen, () => window.matchMedia(query).matches)
}
