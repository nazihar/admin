import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { Refused } from "@/lib/api"

const quietFor = 1500
const nextTryAfter = 20_000

let leaving = Promise.resolve()

/** For what must not be read again before the page that was left has saved it. */
export const untilLeftIsSaved = () => leaving

/**
 * Saves a moment after the last change, one save after the other. What wasn't
 * saved yet when someone goes to another page is saved then.
 */
export function useAutosave(
  save: () => Promise<void>,
  afterLeaving: () => void
) {
  const [isSaving, setIsSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const latest = useRef({ save, afterLeaving })
  const isChanged = useRef(false)
  const isStopped = useRef(false)
  const running = useRef<Promise<void>>(null)
  const timer = useRef<number>(undefined)
  /** Goes up when a save didn't work and is worth trying again. */
  const [tries, setTries] = useState(0)

  useLayoutEffect(() => {
    latest.current = { save, afterLeaving }
  })

  /** Saves what isn't saved yet. Throws if that doesn't work. */
  const saveNow = useCallback(async () => {
    window.clearTimeout(timer.current)
    while (running.current) await running.current.catch(() => undefined)
    if (!isChanged.current || isStopped.current) return
    isChanged.current = false
    setIsSaving(true)
    running.current = latest.current.save()
    try {
      await running.current
      setSavedAt(new Date())
      setError(null)
    } catch (error) {
      isChanged.current = true
      setError(error as Error)
      // Such as without a connection. A refusal would only come again.
      if (!(error instanceof Refused)) {
        setTries((count) => count + 1)
      }
      throw error
    } finally {
      running.current = null
      setIsSaving(false)
    }
  }, [])

  const markChanged = useCallback(() => {
    isChanged.current = true
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => void saveNow().catch(() => undefined),
      quietFor
    )
  }, [saveNow])

  useEffect(() => {
    if (tries === 0) return
    const next = window.setTimeout(
      () => void saveNow().catch(() => undefined),
      nextTryAfter
    )
    return () => window.clearTimeout(next)
  }, [tries, saveNow])

  /** Such as before a draft is deleted. */
  const stop = useCallback(async () => {
    isStopped.current = true
    window.clearTimeout(timer.current)
    while (running.current) await running.current.catch(() => undefined)
  }, [])

  const goOn = useCallback(() => {
    isStopped.current = false
    if (isChanged.current) markChanged()
  }, [markChanged])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if ((isChanged.current || running.current) && !isStopped.current) {
        event.preventDefault()
      }
    }
    window.addEventListener("beforeunload", warn)
    return () => {
      window.removeEventListener("beforeunload", warn)
      window.clearTimeout(timer.current)
      if (isStopped.current || (!isChanged.current && !running.current)) return
      leaving = saveNow().catch(() => undefined)
      void leaving.then(() => latest.current.afterLeaving())
    }
  }, [saveNow])

  return { isSaving, savedAt, error, markChanged, saveNow, stop, goOn }
}
