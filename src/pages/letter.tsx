import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PrinterIcon } from "lucide-react"
import { useNavigate, useParams } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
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
import { letterQuery, useRemoveLetter } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { recordPath } from "@/lib/record-tabs"
import type { LetterDetails } from "../../shared/letters"

export function LetterPage() {
  const { id = "" } = useParams()
  const { data: letter, error, refetch } = useQuery(letterQuery(id))

  return (
    <>
      <RecordBreadcrumb
        code={letter?.employee.code}
        page={letter?.title ?? "Letter"}
        part="letters"
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : letter ? (
        <Letter letter={letter} />
      ) : (
        <Loading>
          <DetailsSkeleton rows={8} />
        </Loading>
      )}
    </>
  )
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
    <>
      <div className="print:hidden">
        <Card>
          <CardHeader className="border-b">
            <CardTitle>{title}</CardTitle>
            <CardDescription>
              <PersonName name={employee.fullName} code={employee.code} />
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            {/* As wide as on paper, so the lines stay easy to read. */}
            <p className="max-w-prose break-words whitespace-pre-wrap">
              {body}
            </p>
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
    </>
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
