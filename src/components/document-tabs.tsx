import { FileSpreadsheetIcon, FileTextIcon, ImageIcon } from "lucide-react"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { fileTypes, isPicture, type FileType } from "../../shared/files"
import type { MemoFile } from "../../shared/memos"

export function FileIcon({ type }: { type: FileType }) {
  if (isPicture(type)) return <ImageIcon />
  return fileTypes[type] === "xlsx" ? <FileSpreadsheetIcon /> : <FileTextIcon />
}

const memoTab = "memo"

/** The memo and what is attached to it, which open in the same place. */
export function DocumentTabs({
  files,
  paper = [],
  opened,
  onOpen,
}: {
  files: MemoFile[]
  /** What people signed on paper. */
  paper?: MemoFile[]
  /** Empty for the memo itself. */
  opened: string | null
  onOpen: (id: string | null) => void
}) {
  if (files.length + paper.length === 0) return null
  return (
    <Tabs
      value={opened ?? memoTab}
      onValueChange={(next: string) => onOpen(next === memoTab ? null : next)}
      className="min-w-0"
    >
      {/* Many files go on to the side, where the row fades. */}
      <div className="-m-1 no-scrollbar scroll-fade-x overflow-x-auto p-1">
        <TabsList
          aria-label="Memo and attachments"
          onClick={({ target }) =>
            (target as Element)
              .closest("[role=tab]")
              ?.scrollIntoView({ block: "nearest", inline: "center" })
          }
        >
          <TabsTrigger value={memoTab} className="px-2.5">
            Memo
          </TabsTrigger>
          {paper.map(({ id, name, type }, index) => (
            <TabsTrigger key={id} value={id} className="px-2.5" title={name}>
              <FileIcon type={type} />
              {paper.length > 1 ? `Signed paper ${index + 1}` : "Signed paper"}
            </TabsTrigger>
          ))}
          {files.map(({ id, name, type }) => (
            <TabsTrigger key={id} value={id} className="px-2.5" title={name}>
              <FileIcon type={type} />
              <span className="max-w-56 truncate">{name}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  )
}
