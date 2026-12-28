import { useEffect, useState } from "react"

/** Milliseconds. What is faster than this shows nothing, so it can't flash. */
const slow = 200

/** Whether something has been going on for longer than a moment. */
export function useIsSlow(isWaiting: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    if (!isWaiting) return
    const timer = window.setTimeout(() => setIsSlow(true), slow)
    return () => {
      window.clearTimeout(timer)
      setIsSlow(false)
    }
  }, [isWaiting])

  return isWaiting && isSlow
}
