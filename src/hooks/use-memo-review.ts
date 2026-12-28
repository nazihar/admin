import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { useSelectedWords } from "@/hooks/use-selected-words"
import { memoMarksQuery, useAddMark } from "@/lib/memo-api"
import {
  filterMarks,
  listOf,
  noMarkFilters,
  type MarkFilters,
  type MarkList,
} from "@/lib/memo-review"
import type {
  MemoDetails,
  MemoMark,
  MemoMarkKind,
  MemoMarkShape,
  MemoVersion,
} from "../../shared/memos"

/** A mark that someone is still writing. */
type MarkDraft = {
  version: string
  page: number
  shape: MemoMarkShape
  text: string
  isPrivate: boolean
}

/** The review of a memo, while someone looks at one of its versions. */
export function useMemoReview(memo: MemoDetails, version: MemoVersion) {
  const { data, error, refetch } = useQuery({
    ...memoMarksQuery(memo.id),
    enabled: memo.canReview,
  })
  const add = useAddMark(memo.id, version.version)
  const [tool, setTool] = useState<MemoMarkKind | null>(null)
  const [draft, setDraft] = useState<MarkDraft | null>(null)
  const [filters, setFilters] = useState<MarkFilters>(noMarkFilters)
  const [list, setList] = useState<MarkList>("open")
  /** The mark that stands out on the page and in the panel. */
  const [chosen, setChosen] = useState<string | null>(null)
  /** Goes up each time, so the same one can come into view again. */
  const [turn, setTurn] = useState(0)
  /** The mark that the page still has to move to. */
  const [target, setTarget] = useState<string | null>(null)
  // Another version doesn't show it, but the words are still there after that.
  const isWriting = draft?.version === version.id
  const { words, clear } = useSelectedWords(memo.canMark && !isWriting)

  /** A new place keeps what someone already wrote. */
  function place(page: number, shape: MemoMarkShape) {
    add.reset()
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
      add.reset()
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
    /** Everyone in the review sees it at once. */
    highlightWords: () => {
      if (!words) return
      const { page, areas } = words
      add.mutate(
        {
          version: version.id,
          page,
          shape: { kind: "highlight", areas },
          text: null,
          isShared: true,
        },
        {
          onSuccess: () => {
            setList("open")
            clear()
          },
        }
      )
    },
    draft: memo.canMark && isWriting ? draft : null,
    place,
    write: (changes: Partial<Pick<MarkDraft, "text" | "isPrivate">>) => {
      add.reset()
      if (draft) setDraft({ ...draft, ...changes })
    },
    discard: () => {
      add.reset()
      setDraft(null)
      setTool(null)
    },
    save: (onSaved: (id: string) => void) => {
      if (!draft) return
      const { text, isPrivate, ...mark } = draft
      // It is on the page at once. If that was wrong, people get it back.
      setDraft(null)
      setTool(null)
      setList("open")
      add
        .mutateAsync({
          ...mark,
          text: text.trim() || null,
          isShared: !isPrivate,
        })
        .then(
          ({ id }) => onSaved(id),
          () => setDraft((next) => next ?? draft)
        )
    },
    isSaving: add.isPending,
    saveError: add.error,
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
    chosen,
    turn,
    setChosen,
    choose,
    target,
    goTo: (mark: MemoMark) => {
      choose(mark)
      setTarget(mark.id)
    },
    arrive: () => setTarget(null),
  }
}

export type MemoReview = ReturnType<typeof useMemoReview>
