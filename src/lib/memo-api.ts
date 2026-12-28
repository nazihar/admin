import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { request, sendPicture } from "@/lib/api"
import { readFile, sendFile, type ReadyFile } from "@/lib/files"
import type { ReadyPdf } from "@/lib/memo-files"
import type {
  LastSigners,
  MemoDetails,
  MemoDraft,
  MemoMark,
  MemoPerson,
  MemoSummary,
  NewMemoMark,
  OwnSignature,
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
      files: { word, pdf, added, removed },
      onAdded,
      onSent,
    }: {
      id: string | null
      draft: MemoDraft
      files: MemoFileChanges
      /** Once a new memo is there, also if its files fail after that. */
      onAdded: (id: string) => void
      /** After each file, with its ID, so the next save leaves it out. */
      onSent: (file: ReadyFile | string, id: string) => void
    }): Promise<void> => {
      let id = known
      if (id) await request<void>(pathOf(id), "PUT", draft)
      else {
        id = (await request<{ id: string }>("/memos", "POST", draft)).id
        onAdded(id)
      }
      const path = pathOf(id)
      for (const file of removed) {
        await request<void>(`${path}/attachment/${file}`, "DELETE")
        onSent(file, file)
      }
      if (word) onSent(word, await sendFile(`${path}/word`, word, word.about))
      if (pdf) {
        const about = { ...pdf.about, pages: pdf.pages }
        onSent(pdf, await sendFile(`${path}/pdf`, pdf, about))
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
  | { type: "publish"; password: string }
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
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ ...memosQuery, exact: true }),
        queryClient.invalidateQueries(waitingMemosQuery),
      ]),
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

export function useAddMark(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (mark: NewMemoMark) =>
      request<{ id: string }>(`${pathOf(id)}/marks`, "POST", mark),
    onSuccess: () => queryClient.invalidateQueries(memoMarksQuery(id)),
  })
}

export type MarkChange =
  | { type: "share" | "unshare" | "delete" }
  | { type: "text"; text: string | null }
  | { type: "resolve"; isResolved: boolean }
  | { type: "replies"; text: string }

export function useChangeMark(id: string, markId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, ...details }: MarkChange) => {
      const path = `${pathOf(id)}/marks/${markId}`
      if (type === "delete") return request<void>(path, "DELETE")
      if (type === "text") return request<void>(path, "PUT", details)
      return request<void>(
        `${path}/${type}`,
        "POST",
        type === "resolve" || type === "replies" ? details : undefined
      )
    },
    onSettled: () => queryClient.invalidateQueries(memoMarksQuery(id)),
  })
}

/** A draft that was never published. */
export function useDeleteMemo(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(pathOf(id), "DELETE"),
    // The memo itself isn't asked for again.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ ...memosQuery, exact: true }),
        queryClient.invalidateQueries(waitingMemosQuery),
      ]),
  })
}
