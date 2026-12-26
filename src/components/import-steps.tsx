import { DownloadIcon } from "lucide-react"

import { CardColumns } from "@/components/card-columns"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"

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

export function ImportProblems({ problems }: { problems: string[] }) {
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
