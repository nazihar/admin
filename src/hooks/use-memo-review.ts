import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { useSelectedWords } from "@/hooks/use-selected-words"
import {
  memoMarksQuery,
  newSendingId,
  useAddMark,
  useChangeMark,
} from "@/lib/memo-api"
import {
  filterMarks,
  listOf,
  noMarkFilters,
  type MarkChange,
  type MarkFilters,
  type MarkList,
} from "@/lib/memo-review"
import type {
  MemoDetails,
  MemoMark,
  MemoMarkKind,
  MemoMarkShape,
  MemoVersion,
  NewMemoMark,
} from "../../shared/memos"

/** A mark that someone is still writing. */
type MarkDraft = {
  version: string
  page: number
  shape: MemoMarkShape
  text: string
  isPrivate: boolean
}

/** A change that could not be saved, so the mark is as it was before. */
type FailedChange = { markId: string; change: MarkChange; error: Error }

/** The review of a memo, while someone looks at one of its versions. */
export function useMemoReview(memo: MemoDetails, version: MemoVersion) {
  const { data, error, refetch } = useQuery({
    ...memoMarksQuery(memo.id),
    enabled: memo.canReview,
  })
  const { mutateAsync: addMark } = useAddMark(memo.id, version.version)
  const { mutateAsync: changeMark } = useChangeMark(memo.id)
  const [saveError, setSaveError] = useState<Error | null>(null)
  const [failed, setFailed] = useState<FailedChange | null>(null)
  const [tool, setTool] = useState<MemoMarkKind | null>(null)
  const [draft, setDraft] = useState<MarkDraft | null>(null)
  const [filters, setFilters] = useState<MarkFilters>(noMarkFilters)
  const [list, setList] = useState<MarkList>("open")
  /** The ID that each new mark got for its first one. Null if it isn't saved. */
  const [savedIds, setSavedIds] = useState<Record<string, string | null>>({})
  // Someone may click a new mark at any moment, even just after it got its ID.
  const idNow = (id: string | null) =>
    id !== null && id in savedIds ? savedIds[id] : id
  /** The mark that stands out on the page and in the panel. */
  const [chosen, setChosen] = useState<string | null>(null)
  /** Goes up each time, so the same one can come into view again. */
  const [turn, setTurn] = useState(0)
  /** The mark that the page still has to move to. */
  const [target, setTarget] = useState<string | null>(null)
  // Another version doesn't show it, but the words are still there after that.
  const isWriting = draft?.version === version.id
  const { words, clear } = useSelectedWords(memo.canMark && !isWriting)

  /** It is on the page at once, and answers the ID that it gets. */
  async function add(mark: Omit<NewMemoMark, "version">): Promise<string> {
    const sending = newSendingId()
    setSaveError(null)
    setList("open")
    const rename = (id: string | null) =>
      setSavedIds((others) => ({ ...others, [sending]: id }))
    try {
      const { id } = await addMark({
        mark: { ...mark, version: version.id },
        sending,
      })
      rename(id)
      return id
    } catch (error) {
      rename(null)
      throw error
    }
  }

  /** A new place keeps what someone already wrote. */
  function place(page: number, shape: MemoMarkShape) {
    setSaveError(null)
    setDraft({
      text: "",
      isPrivate: false,
      ...draft,
      version: version.id,
      page,
      shape,
    })
    if (shape.kind !== "pen") setTool(null)
  }

  function choose(mark: MemoMark) {
    setChosen(mark.id)
    setTurn((count) => count + 1)
    setList(listOf(mark))
    // Otherwise a filter could hide the one that they just chose.
    if (filterMarks([mark], filters).length === 0) setFilters(noMarkFilters)
  }

  return {
    memo,
    version,
    marks: data,
    error,
    refetch,
    tool: memo.canMark ? tool : null,
    setTool: (next: MemoMarkKind | null) => {
      setSaveError(null)
      clear()
      setTool(next)
    },
    /** What someone has selected, but not marked yet. */
    words,
    commentOnWords: () => {
      if (!words) return
      place(words.page, { kind: "highlight", areas: words.areas })
      clear()
    },
    /** For everyone in the review. It is on the page at once. */
    highlightWords: () => {
      if (!words) return
      const { page, areas } = words
      const selectAgain = clear()
      add({
        page,
        shape: { kind: "highlight", areas },
        text: null,
        isShared: true,
      }).catch((error: Error) => {
        setSaveError(error)
        selectAgain()
      })
    },
    draft: memo.canMark && isWriting ? draft : null,
    place,
    write: (changes: Partial<Pick<MarkDraft, "text" | "isPrivate">>) => {
      setSaveError(null)
      if (draft) setDraft({ ...draft, ...changes })
    },
    discard: () => {
      setSaveError(null)
      setDraft(null)
      setTool(null)
    },
    save: (onSaved: (id: string) => void) => {
      if (!draft) return
      const { text, isPrivate, page, shape } = draft
      // It is on the page at once. If that was wrong, people get it back.
      setDraft(null)
      setTool(null)
      add({
        page,
        shape,
        text: text.trim() || null,
        isShared: !isPrivate,
      }).then(onSaved, (error: Error) => {
        setSaveError(error)
        setDraft((next) => next ?? draft)
      })
    },
    saveError,
    /**
     * It shows at once. If it can't be saved, the mark goes back to how it was
     * and comes into view again. Answers whether it was saved.
     */
    change: async (mark: MemoMark, change: MarkChange): Promise<boolean> => {
      setFailed(null)
      try {
        await changeMark({ markId: mark.id, change })
        return true
      } catch (error) {
        setFailed({ markId: mark.id, change, error: error as Error })
        choose(mark)
        return false
      }
    },
    failed,
    forgetFailed: () => setFailed(null),
    filters,
    setFilters,
    list,
    setList: (next: MarkList) => {
      setList(next)
      setChosen(null)
    },
    /** What fits the filters, in the list that is open. */
    listed: filterMarks(data ?? [], filters).filter(
      (mark) => listOf(mark) === list
    ),
    chosen: idNow(chosen),
    turn,
    setChosen,
    choose,
    target: idNow(target),
    goTo: (mark: MemoMark) => {
      choose(mark)
      setTarget(mark.id)
    },
    arrive: () => setTarget(null),
  }
}

export type MemoReview = ReturnType<typeof useMemoReview>
