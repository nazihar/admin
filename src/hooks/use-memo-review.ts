import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { memoMarksQuery, useAddMark } from "@/lib/memo-api"
import { noMarkFilters, type MarkFilters } from "@/lib/memo-review"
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
  const add = useAddMark(memo.id)
  const [tool, setTool] = useState<MemoMarkKind | null>(null)
  const [draft, setDraft] = useState<MarkDraft | null>(null)
  const [filters, setFilters] = useState<MarkFilters>(noMarkFilters)
  /** The mark that stands out on the page and in the panel. */
  const [chosen, setChosen] = useState<string | null>(null)
  /** The mark that the page still has to move to. */
  const [target, setTarget] = useState<string | null>(null)

  return {
    memo,
    version,
    marks: data,
    error,
    refetch,
    tool: memo.canMark ? tool : null,
    setTool,
    draft: memo.canMark ? draft : null,
    /** A new place keeps what someone already wrote. */
    place: (page: number, shape: MemoMarkShape) => {
      add.reset()
      setDraft({
        text: "",
        isPrivate: false,
        ...draft,
        version: version.id,
        page,
        shape,
      })
      if (shape.kind === "comment") setTool(null)
    },
    write: (changes: Partial<Pick<MarkDraft, "text" | "isPrivate">>) => {
      add.reset()
      if (draft) setDraft({ ...draft, ...changes })
    },
    discard: () => {
      add.reset()
      setDraft(null)
    },
    save: (onSaved: () => void) => {
      if (!draft) return
      const { text, isPrivate, ...mark } = draft
      add.mutate(
        { ...mark, text: text.trim() || null, isShared: !isPrivate },
        {
          onSuccess: ({ id }) => {
            setDraft(null)
            // People often highlight several places, one after another.
            if (mark.shape.kind !== "highlight") setTool(null)
            setChosen(id)
            onSaved()
          },
        }
      )
    },
    isSaving: add.isPending,
    saveError: add.error,
    filters,
    setFilters,
    chosen,
    choose: (mark: MemoMark) => setChosen(mark.id),
    target,
    goTo: (mark: MemoMark) => {
      setChosen(mark.id)
      setTarget(mark.id)
    },
    arrive: () => setTarget(null),
  }
}

export type MemoReview = ReturnType<typeof useMemoReview>
