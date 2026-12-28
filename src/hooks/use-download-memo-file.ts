import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { download } from "@/lib/excel"
import { memoFileQuery } from "@/lib/memo-api"
import type { MemoFile } from "../../shared/memos"

/** Fetches a file of a memo only when someone wants it. */
export function useDownloadMemoFile(
  memoId: string | null,
  file: MemoFile | null,
  /** For a file that was only just added here. */
  content?: Blob
) {
  const queryClient = useQueryClient()
  const [isBusy, setIsBusy] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  async function save() {
    if (!file) return
    setIsBusy(true)
    setHasFailed(false)
    try {
      const kept =
        content ??
        (await queryClient.fetchQuery(memoFileQuery(memoId ?? "", file.id)))
          .content
      download(kept, file.name)
    } catch {
      setHasFailed(true)
    } finally {
      setIsBusy(false)
    }
  }

  return {
    save: () => void save(),
    isBusy,
    problem: hasFailed
      ? "Not downloaded. Check your connection, then try again."
      : null,
  }
}
