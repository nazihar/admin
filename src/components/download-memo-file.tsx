import { useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { download } from "@/lib/excel"
import { memoFileQuery } from "@/lib/memo-api"
import type { MemoFile } from "../../shared/memos"

/** Fetches a file only when someone wants it. */
export function DownloadMemoFile({
  memoId,
  file,
  content,
  variant = "outline",
  children = "Download",
}: {
  memoId: string | null
  file: MemoFile
  /** For a file that was only just added here. */
  content?: Blob
  variant?: "default" | "outline"
  children?: ReactNode
}) {
  const queryClient = useQueryClient()
  const [isBusy, setIsBusy] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  async function save() {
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

  return (
    <>
      <Button
        type="button"
        variant={variant}
        disabled={isBusy}
        onClick={() => void save()}
      >
        <DownloadIcon />
        {children}
      </Button>
      {hasFailed && (
        <p role="alert" className="order-last w-full text-destructive">
          Not downloaded. Check your connection, then try again.
        </p>
      )}
    </>
  )
}
