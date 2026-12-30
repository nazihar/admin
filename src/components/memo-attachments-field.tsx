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
import { useChooseFiles } from "@/hooks/use-choose-files"
import { acceptedFiles, formatFileSize, type ReadyFile } from "@/lib/files"
import { mostAttached } from "../../shared/files"
import type { MemoFile } from "../../shared/memos"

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
  const { choose, problem } = useChooseFiles({
    there: [...saved, ...added],
    onAdd,
    tooMany: `A memo can have at most ${mostAttached} attachments.`,
  })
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
          onChoose={choose}
        >
          <PlusIcon />
          Add files
        </FilePicker>
      </div>
      {problem && <FieldError>{problem}</FieldError>}
      <ChosenFiles
        label="Attachments"
        files={[...saved, ...added]}
        onRemove={onRemove}
      />
    </div>
  )
}

/** Files that are there already or are sent later, each with a button. */
export function ChosenFiles({
  label,
  files,
  onRemove,
}: {
  label: string
  files: (MemoFile | ReadyFile)[]
  onRemove: (file: MemoFile | ReadyFile) => void
}) {
  if (files.length === 0) return null
  return (
    <RowList aria-label={label}>
      {files.map((file) => {
        const isNew = "about" in file
        const { name, size } = isNew ? file.about : file
        return (
          <div key={isNew ? file.about.fingerprint : file.id} role="listitem">
            <Item variant="outline" size="sm">
              <ItemMedia variant="icon">
                <PaperclipIcon />
              </ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="break-all">{name}</ItemTitle>
                <ItemDescription>{formatFileSize(size)}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Remove ${name}`}
                  onClick={() => onRemove(file)}
                >
                  <Trash2Icon />
                </Button>
              </ItemActions>
            </Item>
          </div>
        )
      })}
    </RowList>
  )
}
