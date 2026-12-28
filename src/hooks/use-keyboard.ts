import { useEffect, useState } from "react"

/**
 * How much of the bottom of the screen a phone's keyboard covers, so that what
 * someone writes in can stay above it.
 */
export function useKeyboard(): number {
  const [covered, setCovered] = useState(0)

  useEffect(() => {
    const seen = window.visualViewport
    if (!seen) return
    const measure = () => {
      // Two fingers can also make the whole page larger, which is no keyboard.
      const below = window.innerHeight - seen.height - seen.offsetTop
      setCovered(seen.scale === 1 ? Math.max(0, Math.round(below)) : 0)
    }
    seen.addEventListener("resize", measure)
    seen.addEventListener("scroll", measure)
    return () => {
      seen.removeEventListener("resize", measure)
      seen.removeEventListener("scroll", measure)
    }
  }, [])

  return covered
}
