import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PrinterIcon } from "lucide-react"
import { useNavigate, useParams } from "react-router"

import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { letterQuery, useRemoveLetter } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { recordPath } from "@/lib/record-tabs"
import type { LetterDetails } from "../../shared/letters"

export function LetterPage() {
  const { id = "" } = useParams()
  const { data: letter, error, refetch } = useQuery(letterQuery(id))

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!letter)
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  return <Letter letter={letter} />
}

/** The browser suggests the page's title as the name of a PDF. */
function printLetter({ title, employee }: LetterDetails) {
  const pageTitle = document.title
  document.title = `${title}, ${employee.fullName}`
  window.print()
  document.title = pageTitle
}

function Letter({ letter }: { letter: LetterDetails }) {
  const { title, body, employee, writtenAt, writtenBy } = letter
  const [isRemoving, setIsRemoving] = useState(false)

  return (
    <div className="max-w-3xl">
      <div className="flex flex-col gap-4 print:hidden">
        <RecordBreadcrumb code={employee.code} form={title} part="letters" />
        <Card>
          <CardHeader className="border-b">
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              <PersonName name={employee.fullName} code={employee.code} />
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <p className="break-words whitespace-pre-wrap">{body}</p>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">
                Written on {formatDay(writtenAt)} by
              </p>
              <PersonName {...writtenBy} />
            </div>
          </CardContent>
          <CardFooter className="flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setIsRemoving(true)}>
              Remove
            </Button>
            <Button onClick={() => printLetter(letter)}>
              <PrinterIcon />
              Print or save as PDF
            </Button>
          </CardFooter>
        </Card>
      </div>

      {/* On paper, with room at the top for the company's letterhead. */}
      <p className="hidden pt-[20mm] text-[11pt] leading-relaxed break-words whitespace-pre-wrap text-black print:block">
        {body}
      </p>

      <Dialog open={isRemoving} onOpenChange={setIsRemoving}>
        <DialogContent>
          <RemoveLetter letter={letter} close={() => setIsRemoving(false)} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RemoveLetter({
  letter: { id, employee },
  close,
}: {
  letter: LetterDetails
  close: () => void
}) {
  const navigate = useNavigate()
  const { mutate, error, isPending } = useRemoveLetter(id, employee.code)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Remove this letter?</DialogTitle>
        <DialogDescription>
          Its text is deleted and can't be brought back.
        </DialogDescription>
      </DialogHeader>
      <p role="alert" className="text-sm text-destructive">
        {error && "Not removed. Reload the page, then try again."}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          Keep it
        </Button>
        <Button
          variant="destructive"
          disabled={isPending}
          onClick={() =>
            mutate(undefined, {
              onSuccess: () =>
                void navigate(recordPath(employee.code, "letters")),
            })
          }
        >
          Remove letter
        </Button>
      </DialogFooter>
    </>
  )
}
