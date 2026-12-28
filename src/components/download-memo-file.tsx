import type { ReactNode } from "react"
import { DownloadIcon } from "lucide-react"

import { WaitingButton } from "@/components/waiting-button"
import { useDownloadMemoFile } from "@/hooks/use-download-memo-file"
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
  const { save, isBusy, problem } = useDownloadMemoFile(memoId, file, content)

  return (
    <>
      <WaitingButton
        waiting="Loading…"
        type="button"
        variant={variant}
        isWaiting={isBusy}
        onClick={save}
      >
        <DownloadIcon />
        {children}
      </WaitingButton>
      {problem && (
        <p role="alert" className="order-last w-full text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}
