import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { FileIcon } from "@/components/document-tabs"
import { DownloadMemoFile } from "@/components/download-memo-file"
import { LoadProblem } from "@/components/load-problem"
import { PdfPages } from "@/components/pdf-pages"
import { Loading } from "@/components/skeletons"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useObjectUrl } from "@/hooks/use-object-url"
import { usePdf } from "@/hooks/use-pdf"
import { formatFileSize } from "@/lib/files"
import { memoFileQuery } from "@/lib/memo-api"
import { fileTypes, isPicture, type FileType } from "../../shared/files"
import type { MemoFile } from "../../shared/memos"

const kindOf = (type: FileType) =>
  isPicture(type)
    ? "Photo"
    : { pdf: "PDF", docx: "Word", xlsx: "Excel" }[
        fileTypes[type] as "pdf" | "docx" | "xlsx"
      ]

/** A browser can't show Word and Excel files. */
const canShow = (type: FileType) =>
  isPicture(type) || type === "application/pdf"

type Attachment = {
  /** Empty for a memo that isn't saved yet. */
  memoId: string | null
  file: MemoFile
  /** For a file that was only just added here. */
  content?: Blob
}

/** What someone can do with the attachment that is open. */
export const AttachmentBar = ({
  zoom,
  children,
  ...attachment
}: Attachment & {
  /** The buttons for its size. */
  zoom?: ReactNode
  children?: ReactNode
}) => (
  <div className="flex min-h-8 flex-wrap items-center gap-2">
    <p className="text-sm text-muted-foreground">
      {kindOf(attachment.file.type)}, {formatFileSize(attachment.file.size)}
    </p>
    <div className="ml-auto flex flex-wrap items-center gap-1">
      {canShow(attachment.file.type) && (
        <>
          {zoom}
          <DownloadMemoFile {...attachment} />
        </>
      )}
      {children}
    </div>
  </div>
)

/** An attachment in the place of the memo. It is only for reading. */
export function AttachmentView({
  zoom = 1,
  onZoom,
  ...attachment
}: Attachment & { zoom?: number; onZoom?: (zoom: number) => void }) {
  const { memoId, file } = attachment
  const isPdf = file.type === "application/pdf"
  const saved = useQuery({
    ...memoFileQuery(memoId ?? "", file.id),
    enabled: !attachment.content && canShow(file.type),
  })
  const content = attachment.content ?? saved.data?.content
  const { pdf, error } = usePdf(isPdf ? content : undefined)
  const address = useObjectUrl(isPdf ? undefined : content)

  if (!canShow(file.type)) {
    return (
      <OnlyDownload
        {...attachment}
        why={`${kindOf(file.type)} files open on your own device.`}
      />
    )
  }
  if (saved.error) {
    return <LoadProblem error={saved.error} retry={saved.refetch} />
  }
  // Such as one with a password.
  if (error) {
    return (
      <OnlyDownload
        {...attachment}
        why="This PDF can't be shown here. Download it to open it."
      />
    )
  }
  if (pdf) return <PdfPages pdf={pdf} zoom={zoom} onZoom={onZoom} hasText />
  if (address && !isPdf) {
    return (
      <div className="overflow-x-auto rounded-md border">
        <img
          src={address}
          alt={file.name}
          className="max-w-none"
          style={{ width: `${zoom * 100}%` }}
        />
      </div>
    )
  }
  return (
    <Loading>
      <Skeleton className="aspect-[1/1.414] w-full" />
    </Loading>
  )
}

function OnlyDownload({ why, ...attachment }: Attachment & { why: string }) {
  const { name, type, size } = attachment.file
  return (
    <Empty className="min-h-72 border lg:min-h-[calc(100svh-18rem)]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileIcon type={type} />
        </EmptyMedia>
        <EmptyTitle className="break-all">{name}</EmptyTitle>
        <EmptyDescription>{why}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <DownloadMemoFile {...attachment} variant="default">
          Download, {formatFileSize(size)}
        </DownloadMemoFile>
      </EmptyContent>
    </Empty>
  )
}
