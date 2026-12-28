import { useState, type DragEvent, type ReactNode } from "react"
import { FileUpIcon, LoaderCircleIcon } from "lucide-react"

import { FilePicker } from "@/components/file-picker"
import { Card, CardContent } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { FieldError } from "@/components/ui/field"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import type { MemoFiles } from "@/hooks/use-memo-files"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"

const stepWords = {
  download: "Getting the converter. This takes longer only the first time.",
  start: "Starting the converter…",
  convert: "Turning your file into a PDF…",
}

/** What the converter does right now. Empty while it does nothing. */
export function ConverterProgress({ step, share }: MemoFiles) {
  if (!step) return null
  return (
    <div role="status" className="w-full max-w-sm">
      <Progress
        value={step === "download" && share !== null ? share * 100 : null}
      >
        <ProgressLabel className="flex items-center gap-2 text-left font-normal text-muted-foreground">
          <LoaderCircleIcon className="size-4 shrink-0 animate-spin" />
          {stepWords[step]}
        </ProgressLabel>
      </Progress>
    </div>
  )
}

/** Before there is a Word file, all of the document's place takes one. */
export function WordDrop({
  files,
  problem,
}: {
  files: MemoFiles
  problem?: string | null
}) {
  const [isOver, setIsOver] = useState(false)

  function drop(event: DragEvent) {
    event.preventDefault()
    setIsOver(false)
    const [file] = event.dataTransfer.files
    if (file) files.chooseWord(file)
  }

  return (
    <Empty
      className={cn(
        "min-h-[calc(100svh-14rem)] border-2 transition-colors",
        isOver && "border-blue-600 bg-blue-600/5 dark:border-blue-400",
        problem && "border-destructive"
      )}
      onDragOver={(event) => {
        event.preventDefault()
        setIsOver(true)
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={drop}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileUpIcon />
        </EmptyMedia>
        <EmptyTitle>Drop your Word file here</EmptyTitle>
        <EmptyDescription>
          Its pages appear here, and you place the signatures on them. A .docx
          file, up to 10 MB.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <WordPicker files={files}>Choose Word file</WordPicker>
        {problem && <FieldError>{problem}</FieldError>}
        <ConverterProgress {...files} />
      </EmptyContent>
    </Empty>
  )
}

type PickerProps = {
  files: MemoFiles
  variant?: "default" | "outline"
  size?: "default" | "sm"
  children: ReactNode
}

export const WordPicker = ({ files, ...props }: PickerProps) => (
  <FilePicker
    label="Word file"
    accept=".docx"
    onChoose={([file]) => files.chooseWord(file)}
    {...props}
  />
)

export const PdfPicker = ({ files, ...props }: PickerProps) => (
  <FilePicker
    label="PDF from Word"
    accept=".pdf"
    onChoose={([file]) => files.choosePdf(file)}
    {...props}
  />
)

/** The document's card, with what to do on its pages at the top. */
export function PagesCard({
  header,
  hint,
  isHintStrong = false,
  problem,
  children,
}: {
  header?: ReactNode
  hint?: string | null
  /** There is something to do now. */
  isHintStrong?: boolean
  problem?: string | null
  children: ReactNode
}) {
  return (
    // Otherwise the hint could not stay in sight while the page scrolls.
    <Card role="group" aria-label="Pages" className="overflow-visible">
      <CardContent className="flex min-w-0 flex-col gap-3">
        {header}
        {(hint || problem) && (
          <div className="sticky top-12 z-10 -mx-4 flex flex-col gap-2 bg-card px-4 py-1">
            {hint && (
              <p
                role="status"
                className={
                  isHintStrong
                    ? cn("rounded-lg border px-3 py-2", alertTones.amber)
                    : "text-muted-foreground"
                }
              >
                {hint}
              </p>
            )}
            {problem && <FieldError>{problem}</FieldError>}
          </div>
        )}
        {children}
      </CardContent>
    </Card>
  )
}
