import { useState } from "react"
import { PaperclipIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { RowList } from "@/components/row-list"
import { FilePicker } from "@/components/file-picker"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  acceptedFiles,
  BadFile,
  formatFileSize,
  prepareFile,
  type FileProblem,
  type ReadyFile,
} from "@/lib/files"
import { mostAttached } from "../../shared/files"
import type { MemoFile } from "../../shared/memos"

const problemWords: Record<FileProblem, string> = {
  type: "isn't a PDF, photo, Word or Excel file",
  size: "is larger than 10 MB",
  unreadable: "can't be opened",
}

/** The attachments that are there, and new ones that are sent when saving. */
export function MemoAttachmentsField({
  saved,
  added,
  onRemove,
  onAdd,
}: {
  saved: MemoFile[]
  added: ReadyFile[]
  onRemove: (file: MemoFile | ReadyFile) => void
  onAdd: (files: ReadyFile[]) => void
}) {
  const [problem, setProblem] = useState<string | null>(null)
  const count = saved.length + added.length

  async function choose(chosen: File[]) {
    const problems: string[] = []
    const ready: ReadyFile[] = []
    const known = new Set(added.map(({ about }) => about.fingerprint))
    for (const file of chosen) {
      if (count + ready.length >= mostAttached) {
        problems.push(`A memo can have at most ${mostAttached} attachments.`)
        break
      }
      try {
        const one = await prepareFile(file)
        if (known.has(one.about.fingerprint)) continue
        known.add(one.about.fingerprint)
        ready.push(one)
      } catch (error) {
        const why = error instanceof BadFile ? error.problem : "unreadable"
        problems.push(`${file.name} ${problemWords[why]}.`)
      }
    }
    setProblem(problems.join(" ") || null)
    if (ready.length > 0) onAdd(ready)
  }

  const rows = [
    ...saved.map((file) => ({ key: file.id, about: file, file })),
    ...added.map((file) => ({
      key: file.about.fingerprint,
      about: file.about,
      file,
    })),
  ]
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-medium">Attachments</h2>
          <p className="text-muted-foreground">
            Optional. PDF, photo, Word or Excel.
          </p>
        </div>
        <FilePicker
          label="Attachments"
          variant="outline"
          multiple
          accept={acceptedFiles}
          onChoose={(files) => void choose(files)}
        >
          <PlusIcon />
          Add files
        </FilePicker>
      </div>
      {problem && <FieldError>{problem}</FieldError>}
      {rows.length > 0 && (
        <RowList aria-label="Attachments">
          {rows.map(({ key, about, file }) => (
            <div key={key} role="listitem">
              <Item variant="outline" size="sm">
                <ItemMedia variant="icon">
                  <PaperclipIcon />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="break-all">{about.name}</ItemTitle>
                  <ItemDescription>
                    {formatFileSize(about.size)}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label={`Remove ${about.name}`}
                    onClick={() => onRemove(file)}
                  >
                    <Trash2Icon />
                  </Button>
                </ItemActions>
              </Item>
            </div>
          ))}
        </RowList>
      )}
    </div>
  )
}
