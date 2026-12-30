import { useRef, useState, type ReactNode } from "react"
import {
  CheckIcon,
  DownloadIcon,
  EllipsisIcon,
  FilePenLineIcon,
  FileSearchIcon,
  LoaderCircleIcon,
  UploadIcon,
} from "lucide-react"

import { DownloadMemoFile } from "@/components/download-memo-file"
import { FileInput } from "@/components/file-picker"
import { WordPicker } from "@/components/memo-pages-card"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FieldError } from "@/components/ui/field"
import { useDownloadMemoFile } from "@/hooks/use-download-memo-file"
import type { MemoFiles } from "@/hooks/use-memo-files"
import type { WordEditing, WordStep } from "@/hooks/use-word-editing"
import { formatTime } from "@/lib/format"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { MemoFile } from "../../shared/memos"

/** The Word file as it is now, on the server or only here. */
export type CurrentWord = {
  memoId: string | null
  file: MemoFile
  content?: Blob
}

export function EditInWord({
  word,
  isMain,
}: {
  word: WordEditing
  /** It is what someone should do next. */
  isMain: boolean
}) {
  return (
    <WaitingButton
      type="button"
      variant={isMain && !word.step ? "default" : "outline"}
      waiting="Opening…"
      isWaiting={word.isOpening}
      onClick={word.start}
    >
      <FilePenLineIcon />
      {word.step ? "Open again" : "Edit in Word"}
    </WaitingButton>
  )
}

/** Above the pages: Word first, and the other ways in a menu. */
export function WordButtons({
  word,
  current,
  files,
  isMain,
  onWrongPages,
}: {
  word: WordEditing
  current: CurrentWord
  files: MemoFiles
  isMain: boolean
  /** Left out while there are no pages. */
  onWrongPages?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const { memoId, file, content } = current
  const download = useDownloadMemoFile(memoId, file, content)

  return (
    <>
      <div className="flex gap-2">
        <EditInWord word={word} isMain={isMain} />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="More for this file"
              />
            }
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={download.save}>
              <DownloadIcon />
              Download
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => input.current?.click()}>
              <UploadIcon />
              Replace with another file
            </DropdownMenuItem>
            {onWrongPages && (
              <DropdownMenuItem onClick={onWrongPages}>
                <FileSearchIcon />
                Pages look wrong?
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <FileInput
          ref={input}
          label="Word file"
          accept=".docx"
          onChoose={([file]) => files.chooseWord(file)}
        />
      </div>
      {download.problem && (
        <FieldError className="w-full">{download.problem}</FieldError>
      )}
    </>
  )
}

/** A line above the pages. */
export const PagesNote = ({
  className,
  children,
}: {
  className: string
  children: ReactNode
}) => (
  <div
    className={cn(
      "flex items-center gap-2 rounded-lg border px-3 py-2",
      className
    )}
  >
    {children}
  </div>
)

const stepWords: Record<WordStep, string> = {
  waiting:
    "Waiting for Word. If the browser asks, choose Open. If Word shows a yellow bar, click Enable Editing there.",
  shown:
    "Word has the document. If it shows a yellow bar, click Enable Editing there before you type.",
  open: "Open in Word. Press Save there, and the pages here change by themselves.",
}

/** What Word does with the file right now, and what to do if it doesn't. */
export function WordNote({
  word: { step, savedAt, problem },
  current,
  files,
  hasBoxes,
}: {
  word: WordEditing
  current: CurrentWord
  files: MemoFiles
  /** Whether people sign on the pages in the app. */
  hasBoxes: boolean
}) {
  const [needsHelp, setNeedsHelp] = useState(false)
  if (problem) return <FieldError>{problem}</FieldError>
  if (!step) {
    return (
      savedAt && (
        <PagesNote className={alertTones.green}>
          <CheckIcon className="size-4 shrink-0" />
          <span role="status">
            Saved from Word at {formatTime(savedAt)}. Check the{" "}
            {hasBoxes ? "signature boxes" : "pages"} below.
          </span>
        </PagesNote>
      )
    )
  }
  return (
    <>
      <PagesNote className={alertTones.blue}>
        <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
        <span role="status" className="min-w-0 flex-1">
          {stepWords[step]}
          {step === "open" &&
            savedAt &&
            ` Last saved at ${formatTime(savedAt)}.`}
        </span>
        <button
          type="button"
          aria-expanded={needsHelp}
          className="shrink-0 underline underline-offset-4"
          onClick={() => setNeedsHelp(!needsHelp)}
        >
          Not working?
        </button>
      </PagesNote>
      {needsHelp && (
        <div className="flex flex-col gap-3 rounded-lg border border-dashed p-3">
          <p className="font-medium">Word didn't open, or can't save?</p>
          <p className="text-muted-foreground">
            If Word shows "View Only", the Microsoft account in Word can't edit
            on this computer. Then do it this way:
          </p>
          <ol className="list-decimal pl-5 text-muted-foreground">
            <li>Download the Word file.</li>
            <li>Change it in Word or a similar program, and save it.</li>
            <li>Add the changed file here. Everything else stays as it is.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <DownloadMemoFile {...current} />
            <WordPicker files={files}>
              <UploadIcon />
              Add changed file
            </WordPicker>
          </div>
        </div>
      )}
    </>
  )
}
