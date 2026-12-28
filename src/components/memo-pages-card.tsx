import { useState, type DragEvent, type ReactNode } from "react"
import { FileUpIcon, LoaderCircleIcon } from "lucide-react"

import { FilePicker } from "@/components/file-picker"
import { Button } from "@/components/ui/button"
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
import type { PageSize } from "@/hooks/use-pdf"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"

/** From the drop area to the finished pages, nothing on the screen moves. */
const documentHeight = "lg:min-h-[calc(100svh-14rem)]"

const stepWords = {
  read: "Reading your file…",
  open: "Opening the pages…",
  download: "Getting the converter. This takes longer only the first time.",
  start: "Starting the converter…",
  convert: "Turning your file into a PDF…",
}

function FileProgress({
  step,
  share,
}: {
  step: keyof typeof stepWords
  share: number | null
}) {
  return (
    <div role="status" className="w-full max-w-md">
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

/** Where the pages come, as large as the ones that were there before. */
export function ComingPages({
  files,
  isWaiting,
  sizes,
  children,
}: {
  files: MemoFiles
  /** Otherwise the content says what is missing. */
  isWaiting: boolean
  sizes?: PageSize[]
  children?: ReactNode
}) {
  const [first, ...others] = isWaiting && sizes ? sizes : []
  const shape = ({ width, height }: PageSize) => ({
    aspectRatio: `${width} / ${height}`,
  })
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-md border p-4",
          first ? "pt-40" : "flex-1 justify-center",
          isWaiting && !first && "max-lg:aspect-[1/1.414]"
        )}
        style={first && shape(first)}
      >
        {isWaiting ? (
          <FileProgress
            step={files.isBusy ? (files.step ?? "read") : "open"}
            share={files.share}
          />
        ) : (
          children
        )}
      </div>
      {others.map((size, index) => (
        <div key={index} className="rounded-md border" style={shape(size)} />
      ))}
    </div>
  )
}

/** Before there is a Word file, all of the document's place takes one. */
export function WordDrop({
  files,
  problem,
  isInCard = false,
  isTemplate = false,
}: {
  files: MemoFiles
  problem?: string | null
  /** Under the tabs for the attachments. */
  isInCard?: boolean
  isTemplate?: boolean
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
        "border-2 transition-colors",
        !isInCard && documentHeight,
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
        <div className="flex flex-wrap justify-center gap-2">
          <WordPicker files={files}>Choose Word file</WordPicker>
          {isTemplate && (
            <Button type="button" variant="outline">
              Use one of your memos
            </Button>
          )}
        </div>
        {/* It has its place already, so the rest doesn't move for it. */}
        <div className="flex min-h-10 w-full flex-col items-center">
          {problem ? (
            <FieldError>{problem}</FieldError>
          ) : (
            files.step && <FileProgress step={files.step} share={files.share} />
          )}
        </div>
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
  tabs,
  header,
  hint,
  isHintStrong = false,
  problem,
  children,
}: {
  /** For the memo and its attachments. */
  tabs?: ReactNode
  header?: ReactNode
  hint?: string | null
  /** There is something to do now. */
  isHintStrong?: boolean
  problem?: string | null
  children: ReactNode
}) {
  return (
    // Otherwise the hint could not stay in sight while the page scrolls.
    <Card
      role="group"
      aria-label="Pages"
      className={cn("overflow-visible", documentHeight)}
    >
      <CardContent className="flex min-w-0 flex-1 flex-col gap-3">
        {tabs}
        {header}
        {(hint || problem) && (
          <div className="sticky top-12 z-10 -mx-4 flex flex-col gap-2 bg-card px-4 py-1">
            {hint && (
              <p
                role="status"
                className={cn(
                  "rounded-lg border px-3 py-2",
                  isHintStrong ? alertTones.amber : "text-muted-foreground"
                )}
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
