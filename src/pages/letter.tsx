import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PrinterIcon, Trash2Icon } from "lucide-react"
import { useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { useLeave } from "@/components/modal"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RecordHeader } from "@/components/record-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { letterQuery, useRemoveLetter } from "@/lib/api"
import { formatDay } from "@/lib/format"
import { recordPath } from "@/lib/record-tabs"
import type { LetterDetails } from "../../shared/letters"

export function LetterPage() {
  const { id = "" } = useParams()
  const { data: letter, error, refetch } = useQuery(letterQuery(id))

  if (letter && !error) return <Letter letter={letter} />
  return (
    <>
      <RecordHeader code={undefined} page="Letter" isLoading={!error} />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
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

  return (
    <>
      <RecordHeader
        code={employee.code}
        page={title}
        kind="Letter"
        part="letters"
        actions={<RemoveLetter letter={letter} />}
        main={
          <Button onClick={() => printLetter(letter)}>
            <PrinterIcon />
            Print or save as PDF
          </Button>
        }
      />
      <div className="print:hidden">
        <Card>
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
        </Card>
      </div>

      {/* On paper, with room at the top for the company's letterhead. */}
      <p className="hidden pt-[20mm] text-[11pt] leading-relaxed break-words whitespace-pre-wrap text-black print:block">
        {body}
      </p>
    </>
  )
}

function RemoveLetter({ letter: { id, employee } }: { letter: LetterDetails }) {
  const leave = useLeave()
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending } = useRemoveLetter(id, employee.code)

  return (
    <>
      <Button variant="outline" onClick={() => setIsAsking(true)}>
        <Trash2Icon />
        Remove
      </Button>
      <AskDialog
        isOpen={isAsking}
        close={() => setIsAsking(false)}
        title="Remove this letter?"
        no="Keep it"
        yes="Remove letter"
        problem={error && "Not removed. Reload the page, then try again."}
        isPending={isPending}
        onYes={() =>
          mutate(undefined, {
            onSuccess: () => leave(recordPath(employee.code, "letters")),
          })
        }
      >
        Its text is deleted and can't be brought back.
      </AskDialog>
    </>
  )
}
