import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"

import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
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
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { fieldProblem, meQuery, Refused, useRequestCorrection } from "@/lib/api"
import { correctionLabels } from "@/lib/labels"
import { readText } from "@/lib/record-form"
import { daysToCorrect, daysToEnter } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import type { CorrectionKind } from "../../shared/requests"
import { officeToday } from "../../shared/today"

const kindItems = Object.entries(correctionLabels).map(([value, label]) => ({
  value: value as CorrectionKind,
  label,
}))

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
  const daysBack = code ? daysToEnter : daysToCorrect
  const isWaiting = error instanceof Refused && error.code === "already_pending"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const shared = {
      date: readText(form, "date"),
      note: readText(form, "note"),
    }
    mutate(
      kind === "home"
        ? { kind, ...shared }
        : {
            kind,
            startedAt: readText(form, "startedAt"),
            endedAt: readText(form, "endedAt"),
            ...shared,
          },
      { onSuccess: ({ id }) => void navigate(`/requests/${id}`) }
    )
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Change">
        <FormField id="kind" label="What should change?">
          <Select
            items={kindItems}
            value={kind}
            onValueChange={(value) => value && setKind(value)}
          >
            <SelectTrigger id="kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          id="date"
          label="Day"
          help={
            kind === "home"
              ? `Up to ${daysToCorrect} days from now.`
              : `From the last ${daysBack} days.`
          }
          problem={
            isWaiting
              ? code
                ? "A request for this day waits for an answer. Open it from the attendance page."
                : "You already asked for a change on this day."
              : fieldProblem(
                  error,
                  "date",
                  "Choose a day when your attendance was counted."
                )
          }
        >
          <Input
            id="date"
            name="date"
            type="date"
            min={addDays(today, -daysBack)}
            max={kind === "home" ? addDays(today, daysToCorrect) : today}
            defaultValue={address.get("date") ?? undefined}
            required
          />
        </FormField>
        {kind === "times" && (
          <>
            <FormField id="startedAt" label="Started at">
              <Input id="startedAt" name="startedAt" type="time" required />
            </FormField>
            <FormField
              id="endedAt"
              label="Finished at"
              problem={fieldProblem(
                error,
                "endedAt",
                "Choose a time after the start."
              )}
            >
              <Input id="endedAt" name="endedAt" type="time" required />
            </FormField>
          </>
        )}
        <div className="sm:col-span-2">
          <FormField
            id="note"
            label="Reason"
            help={
              code
                ? "This person, their manager and HR can read this."
                : "Only your manager and HR can read this."
            }
            problem={fieldProblem(error, "note", "Enter a reason.")}
          >
            <Input
              id="note"
              name="note"
              placeholder={
                code
                  ? "Such as: The device was off"
                  : "Such as: Forgot to punch out"
              }
              maxLength={500}
              autoComplete="off"
              required
            />
          </FormField>
        </div>
      </FormSection>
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
    </form>
  )
}
