import type { ReactNode } from "react"
import { DownloadIcon } from "lucide-react"
import { Link } from "react-router"

import { CardColumns } from "@/components/card-columns"
import { FormField } from "@/components/form-field"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { formatCount } from "@/lib/format"
import { cn } from "@/lib/utils"

const mostProblemsShown = 50

/** The first two steps of every Excel import. */
export function ImportSteps({
  template,
  file,
  problem,
  isBusy,
  onDownload,
  onChoose,
}: {
  template: string
  file: string
  problem: string | null
  isBusy: boolean
  onDownload: () => void
  onChoose: (file: File | undefined) => void
}) {
  return (
    <CardColumns>
      <Card>
        <CardHeader>
          <CardTitle>1. Fill in the template</CardTitle>
          <CardDescription>{template}</CardDescription>
        </CardHeader>
        <CardFooter className="justify-end">
          <Button variant="outline" disabled={isBusy} onClick={onDownload}>
            <DownloadIcon />
            Download template
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>2. Choose your file</CardTitle>
          <CardDescription>{file}</CardDescription>
        </CardHeader>
        <CardContent>
          <FormField id="file" label="Excel file" problem={problem}>
            <Input
              id="file"
              type="file"
              accept=".xlsx"
              disabled={isBusy}
              // Lets HR choose the same file again after correcting it.
              onClick={(event) => (event.currentTarget.value = "")}
              onChange={(event) => onChoose(event.target.files?.[0])}
            />
          </FormField>
        </CardContent>
      </Card>
    </CardColumns>
  )
}

/** The last step: what is wrong in the file, or what it adds. */
export function ImportResult({
  title,
  about,
  problems,
  ignoredHeaders,
  isBusy,
  save,
  children,
}: {
  /** Once nothing is wrong, such as "Check and import". */
  title: string
  /** What is in the file, such as "12 people in the file". */
  about: string
  problems: string[]
  /** Columns that are not in the template. */
  ignoredHeaders: string[]
  isBusy: boolean
  /** Left out when there is nothing to save. */
  save?: {
    label: string
    waiting?: string
    cancelTo: string
    onSave: () => void
  }
  /** Shown once nothing is wrong. */
  children?: ReactNode
}) {
  const isReady = problems.length === 0
  return (
    <Card role="group" aria-label="Result">
      <CardHeader className="border-b">
        <CardTitle>
          {isReady ? `3. ${title}` : "Correct these in Excel first"}
        </CardTitle>
        <CardDescription role="status">
          {about}
          {!isReady &&
            `, ${formatCount(problems.length, "problem", "problems")}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ImportProblems problems={problems} />
        {ignoredHeaders.length > 0 && (
          <p className="break-words">
            <span className="font-medium">Columns left out:</span>{" "}
            {ignoredHeaders.join(", ")}
          </p>
        )}
        {isReady && children}
      </CardContent>
      {isReady && save && (
        <CardFooter className="justify-end gap-2">
          <Link
            to={save.cancelTo}
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Cancel
          </Link>
          <WaitingButton
            waiting={save.waiting}
            isWaiting={isBusy}
            onClick={save.onSave}
          >
            {save.label}
          </WaitingButton>
        </CardFooter>
      )}
    </Card>
  )
}

function ImportProblems({ problems }: { problems: string[] }) {
  if (problems.length === 0) return null
  return (
    <>
      <ul className="flex flex-col gap-1">
        {problems.slice(0, mostProblemsShown).map((problem) => (
          <li key={problem} className="break-words">
            {problem}
          </li>
        ))}
      </ul>
      {problems.length > mostProblemsShown && (
        <p className="text-muted-foreground">
          The first {mostProblemsShown} are shown.
        </p>
      )}
    </>
  )
}
