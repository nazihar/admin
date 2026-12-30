import { useRef } from "react"
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { ownName, Refused, reloadAfter, request, sendPicture } from "@/lib/api"
import { untilLeftIsSaved } from "@/hooks/use-autosave"
import { putBack, showAtOnce } from "@/lib/at-once"
import { readFile, sendFile, type ReadyFile } from "@/lib/files"
import type { ReadyPdf } from "@/lib/memo-files"
import { isLeftToWriter } from "@/lib/memo-words"
import { nextNumber, withChange, type MarkChange } from "@/lib/memo-review"
import type {
  LastSigners,
  MemoDetails,
  MemoDraft,
  MemoFile,
  MemoMark,
  MemoPerson,
  MemoStart,
  MemoSummary,
  MemoTemplates,
  NewMemoMark,
  OwnSignature,
  WordState,
} from "../../shared/memos"

export const ownSignatureQuery = queryOptions({
  queryKey: ["signature"],
  queryFn: () => request<OwnSignature | null>("/signature"),
})

/** Without a picture, it removes the one that is there. */
export function useSaveSignature() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (picture: Blob | null) => sendPicture("/signature", picture),
    onSuccess: () => queryClient.invalidateQueries(ownSignatureQuery),
  })
}

export const memosQuery = queryOptions({
  queryKey: ["memos"],
  queryFn: () => request<MemoSummary[]>("/memos"),
})

/** What someone has to do, or has not seen yet. */
export const waitingMemosQuery = queryOptions({
  queryKey: ["memos", "waiting"],
  queryFn: () => request<MemoSummary[]>("/memos/waiting"),
})

const pathOf = (id: string) => `/memos/${encodeURIComponent(id)}`

export const memoQuery = (id: string) =>
  queryOptions({
    queryKey: ["memos", id],
    queryFn: () => request<MemoDetails>(pathOf(id)),
    // People sign what it says now, not a minute ago.
    staleTime: 0,
  })

/** For "Same people as last time". Empty before the first memo. */
export const lastSignersQuery = queryOptions({
  queryKey: ["memos", "last-signers"],
  queryFn: () => request<LastSigners | null>("/memos/last-signers"),
})

/** Everyone who can be asked to sign. */
export const memoPeopleQuery = queryOptions({
  queryKey: ["memo-people"],
  queryFn: () => request<MemoPerson[]>("/memos/people"),
})

export const memoTemplatesQuery = queryOptions({
  queryKey: ["memo-templates"],
  queryFn: async () => {
    await untilLeftIsSaved()
    return request<MemoTemplates>("/memo-templates")
  },
})

/** Everyone who can be asked to sign, and the admin who makes the template. */
export const templatePeopleQuery = queryOptions({
  queryKey: ["memo-people", "templates"],
  queryFn: () => request<MemoPerson[]>("/memo-templates/people"),
})

/**
 * What this admin changes in a template, until they save it. The server gives
 * the same one again if they left it unfinished.
 */
export const templateDraftQuery = (id: string) =>
  queryOptions({
    queryKey: ["memo-template-draft", id],
    queryFn: async () => {
      await untilLeftIsSaved()
      return request<{ id: string; isResumed: boolean }>(
        `/memo-templates/${encodeURIComponent(id)}/draft`,
        "POST"
      )
    },
    // Each visit asks once.
    staleTime: Infinity,
    gcTime: 0,
  })

/** What desktop Word does with the file of a draft. */
export const wordStateQuery = (id: string) =>
  queryOptions({
    queryKey: ["memo-in-word", id],
    queryFn: () => request<WordState>(`${pathOf(id)}/in-word`),
    staleTime: 0,
  })

/** Gives the address that Word opens. */
export const useOpenInWord = () =>
  useMutation({
    mutationFn: (id: string) =>
      request<{ path: string; state: WordState }>(
        `${pathOf(id)}/in-word`,
        "POST"
      ),
  })

export const useCloseWord = () =>
  useMutation({
    mutationFn: (id: string) =>
      request<WordState>(`${pathOf(id)}/in-word`, "DELETE"),
  })

/** A new memo, filled in from a template or an earlier memo. */
export function useStartMemo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (start: MemoStart) =>
      request<{ id: string }>("/memos/start", "POST", start),
    onSuccess: () =>
      queryClient.invalidateQueries({ ...memosQuery, exact: true }),
  })
}

/** A new template, filled in from an own memo. */
export function useStartTemplate() {
  return useMutation({
    mutationFn: (start: { memo: string; replaces: string | null }) =>
      request<{ id: string }>(
        "/memo-templates/drafts/from-memo",
        "POST",
        start
      ),
  })
}

/** Everyone starts from it then. */
export function useSaveTemplate() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (draftId: string) =>
      request<void>(`/memo-templates/drafts/${draftId}/save`, "POST"),
    onSuccess: () => queryClient.invalidateQueries(memoTemplatesQuery),
  })
}

export function useDeleteTemplate(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      request<void>(`/memo-templates/${encodeURIComponent(id)}`, "DELETE"),
    onSuccess: () => queryClient.invalidateQueries(memoTemplatesQuery),
  })
}

/** A file never changes, so it is only fetched once while it is open. */
export const memoFileQuery = (id: string, fileId: string) =>
  queryOptions({
    queryKey: ["opened-file", fileId],
    queryFn: () => readFile(`${pathOf(id)}/files`, fileId),
    staleTime: "static",
  })

/** The signatures of a version by their step. More come with each one. */
export const memoSignaturesQuery = (
  id: string,
  version: string,
  count: number
) =>
  queryOptions({
    queryKey: ["memo-signatures", version, count],
    queryFn: () =>
      request<Record<string, string>>(`${pathOf(id)}/signatures/${version}`),
    staleTime: "static",
  })

export type MemoFileChanges = {
  word: ReadyFile | null
  pdf: ReadyPdf | null
  /** The Word file that the PDF was made from, if the server has it. */
  pdfOf: string | undefined
  added: ReadyFile[]
  /** The IDs of attachments that this version leaves out. */
  removed: string[]
}

/**
 * Saves what the initiator prepares. Without an ID, it is a new memo. This
 * happens every few seconds, so lists only load again when someone opens them.
 */
export function useSaveMemo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id: known,
      draft,
      files: { word, pdf, pdfOf, added, removed },
      isTemplate,
      onAdded,
      onSent,
      isFollowingWord,
    }: {
      id: string | null
      isTemplate: boolean
      draft: MemoDraft
      files: MemoFileChanges
      /** Once a new memo is there, also if its files fail after that. */
      onAdded: (id: string) => void
      /** After each file, with its ID, so the next save leaves it out. */
      onSent: (file: ReadyFile | string, id: string) => void
      /** Whether the page gets what Word saved, and makes the pages itself. */
      isFollowingWord: () => Promise<boolean>
    }): Promise<void> => {
      let id = known
      if (id) await request<void>(pathOf(id), "PUT", draft)
      else {
        id = (
          await request<{ id: string }>(
            isTemplate ? "/memo-templates/drafts" : "/memos",
            "POST",
            draft
          )
        ).id
        onAdded(id)
      }
      const path = pathOf(id)
      for (const file of removed) {
        await request<void>(`${path}/attachment/${file}`, "DELETE")
        onSent(file, file)
      }
      let wordId = pdfOf
      if (word) {
        wordId = await sendFile(`${path}/word`, word, word.about)
        onSent(word, wordId)
      }
      if (pdf) {
        const about = { ...pdf.about, pages: pdf.pages }
        try {
          const of = wordId && { word: wordId }
          onSent(pdf, await sendFile(`${path}/pdf`, pdf, about, of))
        } catch (error) {
          const isOld =
            error instanceof Refused && error.code === "record_changed"
          if (!isOld || !(await isFollowingWord())) throw error
          // Word saved again meanwhile, so these pages are of no use, and new
          // ones are on their way.
          onSent(pdf, "")
        }
      }
      for (const file of added) {
        onSent(file, await sendFile(`${path}/attachment`, file, file.about))
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["memos"],
        refetchType: "none",
      }),
  })
}

export type MemoStepChange =
  /** The password only if it takes a signature. */
  | { type: "publish"; password?: string }
  | { type: "approve"; version: string }
  | { type: "sign"; version: string; password: string }
  | { type: "return"; version: string; reason: string | null }
  | { type: "take-back" }
  | { type: "cancel"; reason: string | null }
  | { type: "replace"; step: string; person: string; reason: string }

export function useChangeMemo(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, ...details }: MemoStepChange) =>
      request<void>(
        `${pathOf(id)}/${type}`,
        "POST",
        type === "take-back" ? undefined : details
      ),
    // Also after a refusal, which often means that something changed.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["memos"] }),
  })
}

/** Until when this person has seen everything. The memo itself stays as it is. */
export function useSeeMemo(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (until: string) =>
      request<void>(`${pathOf(id)}/seen`, "POST", { until }),
    // It isn't new anymore at once.
    onMutate: async () => {
      const see = (memos: MemoSummary[]) =>
        memos.map((memo) =>
          memo.id === id ? { ...memo, hasNews: false } : memo
        )
      const stillWaits = (memo: MemoSummary) =>
        memo.id !== id ||
        memo.isMyTurn ||
        memo.needsOther ||
        isLeftToWriter(memo)
      const undo = (now: MemoSummary[], before: MemoSummary[]) =>
        putBack(now, before, id)
      return [
        await showAtOnce(queryClient, memosQuery.queryKey, see, undo),
        await showAtOnce(
          queryClient,
          waitingMemosQuery.queryKey,
          (memos: MemoSummary[]) => see(memos).filter(stillWaits),
          undo
        ),
      ]
    },
    onError: (_error, _until, undo) => undo?.forEach((one) => one()),
    onSettled: (_, error) =>
      Promise.all([
        reloadAfter(queryClient, error, { ...memosQuery, exact: true }),
        reloadAfter(queryClient, error, waitingMemosQuery),
      ]),
  })
}

/**
 * What people signed on paper: files that are there already, and new ones that
 * are sent first. After a failure, those that arrived aren't sent again.
 */
export function useSavePaper(id: string) {
  const queryClient = useQueryClient()
  const sent = useRef(new Map<ReadyFile, string>())
  return useMutation({
    mutationFn: async ({
      files,
      place,
    }: {
      files: (MemoFile | ReadyFile)[]
      place: string | null
    }) => {
      const path = `${pathOf(id)}/paper`
      const ids: string[] = []
      for (const file of files) {
        if ("id" in file) {
          ids.push(file.id)
          continue
        }
        const fileId =
          sent.current.get(file) ?? (await sendFile(path, file, file.about))
        sent.current.set(file, fileId)
        ids.push(fileId)
      }
      await request<void>(path, "PUT", { files: ids, place })
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["memos"] }),
  })
}

/** Who gets the memo once it is approved. */
export function useChangeMemoCopies(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (copied: string[]) =>
      request<void>(`${pathOf(id)}/copied`, "PUT", { copied }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["memos"] }),
  })
}

/** What people marked and wrote, in every version. */
export const memoMarksQuery = (id: string) =>
  queryOptions({
    queryKey: ["memos", id, "marks"],
    queryFn: () => request<MemoMark[]>(`${pathOf(id)}/marks`),
    staleTime: 0,
  })

/** What every change to the review has in common. It shows at once. */
function useMarksAtOnce(id: string) {
  const queryClient = useQueryClient()
  const { queryKey } = memoMarksQuery(id)
  const mutationKey = [...queryKey, "change"]
  return {
    options: {
      mutationKey,
      // One after the other, so the last change is also the last one saved.
      scope: { id: mutationKey.join() },
    },
    ownName: () => ownName(queryClient),
    show: (markId: string, change: (marks: MemoMark[]) => MemoMark[]) =>
      showAtOnce(queryClient, queryKey, change, (now, before) =>
        putBack(now, before, markId)
      ),
    /** Only after the last one, because its answer has all of them. */
    reload: (error: Error | null) => {
      if (queryClient.isMutating({ mutationKey }) > 1) return
      void reloadAfter(queryClient, error, { queryKey })
    },
  }
}

const sendingMark = "sending-"

/** What a new mark is called until the server has given it an ID. */
export const newSendingId = () => sendingMark + crypto.randomUUID()

/** The server doesn't know it yet, so nobody can answer it. */
export const isSending = ({ id }: MemoMark) => id.startsWith(sendingMark)

export function useAddMark(id: string, version: number) {
  const { options, ownName, show, reload } = useMarksAtOnce(id)
  return useMutation({
    ...options,
    mutationFn: ({ mark }: { mark: NewMemoMark; sending: string }) =>
      request<{ id: string }>(`${pathOf(id)}/marks`, "POST", mark),
    onMutate: ({ mark: { page, shape, text, isShared }, sending }) =>
      show(sending, (marks) => [
        ...marks,
        {
          id: sending,
          number: isShared ? nextNumber(marks) : null,
          version,
          page,
          shape,
          text,
          by: ownName(),
          at: new Date().toISOString(),
          isMine: true,
          isShared,
          canChange: false,
          resolved: null,
          replies: [],
        },
      ]),
    onSuccess: ({ id }, { sending }) =>
      show(id, (marks) =>
        marks.map((mark) =>
          mark.id === sending ? { ...mark, id, canChange: true } : mark
        )
      ),
    onError: (_error, _mark, undo) => undo?.(),
    onSettled: (_, error) => reload(error),
  })
}

export function useChangeMark(id: string) {
  const { options, ownName, show, reload } = useMarksAtOnce(id)
  return useMutation({
    ...options,
    mutationFn: ({
      markId,
      change,
    }: {
      markId: string
      change: MarkChange
    }) => {
      const { type, ...details } = change
      const path = `${pathOf(id)}/marks/${markId}`
      if (type === "delete") return request<void>(path, "DELETE")
      if (type === "text") return request<void>(path, "PUT", details)
      return request<void>(
        `${path}/${type}`,
        "POST",
        type === "resolve" || type === "replies" ? details : undefined
      )
    },
    onMutate: ({ markId, change }) =>
      show(markId, (marks) => withChange(marks, markId, change, ownName())),
    onError: (_error, _change, undo) => undo?.(),
    onSettled: (_, error) => reload(error),
  })
}

/** A draft that was never published. */
export function useDeleteMemo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(pathOf(id), "DELETE"),
    // The memo itself isn't asked for again.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ ...memosQuery, exact: true }),
        queryClient.invalidateQueries(waitingMemosQuery),
      ]),
  })
}
