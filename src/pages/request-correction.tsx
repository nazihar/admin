import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"

import { CorrectionFields } from "@/components/correction-fields"
import { Form } from "@/components/form"
import { FormFooter } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card"
import { meQuery, Refused, useRequestCorrection } from "@/lib/api"
import { readCorrection } from "@/lib/read-correction"
import { cn } from "@/lib/utils"
import { daysToCorrect, daysToEnter } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import type { CorrectionKind } from "../../shared/requests"
import { officeToday } from "../../shared/today"

export function RequestCorrectionPage() {
  const { data: me, refetch } = useQuery(meQuery)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/attendance" />}>
              Attendance
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Ask for a change</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {me && !me.employee ? (
        <LoadProblem
          error={new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      ) : (
        <CorrectionForm />
      )}
    </div>
  )
}

/** Where HR corrects a day for someone else. */
export function EnterCorrectionPage() {
  const { code = "" } = useParams()

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <RecordBreadcrumb code={code} form="Correct a day" />
      <CorrectionForm code={code} />
    </div>
  )
}

/** With a code, HR enters it for that person and it is approved at once. */
function CorrectionForm({ code }: { code?: string }) {
  const navigate = useNavigate()
  const [address] = useSearchParams()
  const { mutate, error, isPending, reset } = useRequestCorrection(code)
  const [kind, setKind] = useState<CorrectionKind>("times")
  const today = officeToday()
  const date = address.get("date")
  const daysBack = code ? daysToEnter : daysToCorrect
  const isWaiting = error instanceof Refused && error.code === "already_pending"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate(readCorrection(new FormData(event.currentTarget), kind), {
      onSuccess: ({ id }) => void navigate(`/requests/${id}`),
    })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      {date && date <= today && (
        <Card size="sm">
          <CardHeader>
            <CardTitle>
              {code ? "Were they on leave?" : "Were you on leave?"}
            </CardTitle>
            <CardAction>
              <Link
                to={
                  code
                    ? `/employees/${code}/leave/new?date=${date}`
                    : `/leave/new?date=${date}`
                }
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                {code ? "Enter leave" : "Request leave"}
              </Link>
            </CardAction>
          </CardHeader>
        </Card>
      )}
      <CorrectionFields
        kind={kind}
        onKindChange={setKind}
        error={error}
        firstDay={addDays(today, -daysBack)}
        lastDay={kind === "times" ? today : addDays(today, daysToCorrect)}
        dayHelp={
          kind === "times"
            ? `From the last ${daysBack} days.`
            : `Up to ${daysToCorrect} days from now.`
        }
        dayProblem={
          !isWaiting
            ? undefined
            : code
              ? "A request for these days waits for an answer. Open it from the attendance page."
              : "You already asked for a change on one of these days."
        }
        dayInput={{ defaultValue: date ?? undefined }}
        readers={code ? "This person, their manager" : "Only your manager"}
        isForOthers={code !== undefined}
      />
      {code && (
        <p className="text-sm text-muted-foreground">
          This is approved at once. The person and their manager get an email.
        </p>
      )}
      <FormFooter
        label={code ? "Save correction" : "Send request"}
        error={isWaiting ? null : error}
        isPending={isPending}
        cancelTo={code ? `/employees/${code}/attendance` : "/attendance"}
      />
    </Form>
  )
}
