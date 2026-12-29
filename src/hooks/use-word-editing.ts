import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Refused } from "@/lib/api"
import { useCloseWord, useOpenInWord, wordStateQuery } from "@/lib/memo-api"
import { refusalWords } from "@/lib/refusal-words"
import type { MemoFile } from "../../shared/memos"
import { officeToday } from "../../shared/today"

const askEvery = 5000
/** For the browser's question, and for Word to start. */
const waitForWord = 3 * 60_000
/** For someone who reads it in Protected View before they click Enable Editing. */
const waitForEditing = 60 * 60_000

/**
 * Word starts, then it shows the file, often in Protected View, and then it can
 * change it.
 */
export type WordStep = "waiting" | "shown" | "open"

/**
 * Opens the Word file of a draft in desktop Word, and notices when Word saves
 * it. The page only hears about Word from the server, so it asks every few
 * seconds while the file is open.
 */
export function useWordEditing({
  memoId,
  isOn,
  prepare,
  onSaved,
}: {
  memoId: string | null
  /** Not on phones, where the pages can't follow. */
  isOn: boolean
  /** Sends what the page still has, and gives the ID of the draft. */
  prepare: () => Promise<string>
  /** Gets what Word saved. Called again if that failed. */
  onSaved: (file: MemoFile) => void
}) {
  /**
   * Since someone clicked, until Word opened it and closed it again. With when
   * Word had fetched it before that.
   */
  const [started, setStarted] = useState<{ readBefore: string | null } | null>(
    null
  )
  const [hasOpened, setHasOpened] = useState(false)
  const [isOpening, setIsOpening] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { mutateAsync: open } = useOpenInWord()
  const { mutateAsync: close } = useCloseWord()

  const queryClient = useQueryClient()
  const query = wordStateQuery(memoId ?? "")
  const { data, dataUpdatedAt, refetch } = useQuery({
    ...query,
    enabled: isOn && memoId !== null,
    refetchOnWindowFocus: "always",
    refetchInterval: ({ state }) =>
      state.data?.isOpen || started ? askEvery : false,
  })
  const isLocked = data?.isOpen ?? false
  if (isLocked !== hasOpened) {
    setHasOpened(isLocked)
    // It was open, and now it is closed.
    if (!isLocked) setStarted(null)
  }

  const isRead = !!data?.readAt && data.readAt !== started?.readBefore
  const step: WordStep | null = isLocked
    ? "open"
    : !started
      ? null
      : isRead
        ? "shown"
        : "waiting"

  // Such as on a computer without Word. Word never says that it closed a file
  // that it only showed.
  useEffect(() => {
    if (!started || isLocked) return
    const giveUp = window.setTimeout(
      () => setStarted(null),
      isRead ? waitForEditing : waitForWord
    )
    return () => window.clearTimeout(giveUp)
  }, [started, isLocked, isRead])

  const saved = data?.saved ?? null
  const report = useRef(onSaved)
  useLayoutEffect(() => {
    report.current = onSaved
  })
  // Each answer counts, so what failed is tried again.
  useEffect(() => {
    if (saved) report.current(saved)
  }, [saved, dataUpdatedAt])

  async function start() {
    setProblem(null)
    setIsOpening(true)
    try {
      const { path, readAt } = await open(await prepare())
      // Word may not fetch it again if it already shows it.
      setStarted((now) => (now && isRead ? { ...now } : { readBefore: readAt }))
      // The browser hands it to Word, and the page stays.
      window.location.href = `ms-word:ofe|u|${window.location.origin}${path}`
    } catch (error) {
      setProblem(
        error instanceof Refused && error.fields.includes("size")
          ? "Word can only save files up to 4 MB here. Download it, change it, then add the changed file."
          : refusalWords(error as Error).replace("Not saved.", "Not opened.")
      )
    } finally {
      setIsOpening(false)
    }
  }

  const savedAt = data?.savedAt ? new Date(data.savedAt) : null
  return {
    isOn,
    start: () => void start(),
    isOpening,
    problem,
    step,
    /** Word can have changes that aren't saved yet. */
    isOpen: isLocked,
    /** Only today, because a time says nothing about another day. */
    savedAt:
      saved && savedAt && officeToday(savedAt) === officeToday()
        ? savedAt
        : null,
    /** Asks the server once more, before something that can't wait for it. */
    check: async () => (await refetch()).data ?? null,
    /** Word can't save anymore after this. Gives what it saved until then. */
    async stop() {
      if (!memoId) return null
      const last = await close(memoId)
      setStarted(null)
      await queryClient.cancelQueries(query)
      queryClient.setQueryData(query.queryKey, last)
      return last
    },
    /** Someone chose another file here, so the server lets go of Word too. */
    forget: () => setStarted(null),
  }
}

export type WordEditing = ReturnType<typeof useWordEditing>
