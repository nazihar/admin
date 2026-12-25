import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router"

import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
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
import { Skeleton } from "@/components/ui/skeleton"
import {
  employeeLeaveQuery,
  fieldProblem,
  meQuery,
  Refused,
  useRequestLeave,
} from "@/lib/api"
import { formatDays } from "@/lib/format"
import { halfDayLabels } from "@/lib/labels"
import { readText } from "@/lib/record-form"
import { daysToEnter } from "../../shared/attendance"
import type { EmployeeLeave } from "../../shared/leave"
import {
  halfDays,
  leaveDaysByYear,
  sumDays,
  type HalfDay,
} from "../../shared/leave-days"

const partItems: { value: HalfDay | null; label: string }[] = [
  { value: null, label: "Whole day" },
  ...halfDays.map((value) => ({ value, label: halfDayLabels[value] })),
]

export function RequestLeavePage() {
  const { data: me } = useQuery(meQuery)
  const code = me?.employee?.code
  const { data, error, refetch } = useQuery({
    ...employeeLeaveQuery(code ?? ""),
    enabled: code !== undefined,
  })

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/leave" />}>Leave</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Request leave</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {error || (me && !me.employee) ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      ) : data ? (
        <LeaveForm leave={data} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

/** Where HR writes down leave for someone else. */
export function EnterLeavePage() {
  const { code = "" } = useParams()
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <RecordBreadcrumb code={code} form="Enter leave" />
      {error || (data && !data.canCorrect) ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      ) : data ? (
        <>
          <PersonName name={data.fullName} code={data.code} />
          <LeaveForm leave={data} isForOther />
        </>
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}

function LeaveForm({
  leave,
  isForOther = false,
}: {
  leave: EmployeeLeave
  /** HR enters it, so it is approved at once. */
  isForOther?: boolean
}) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useRequestLeave(
    isForOther ? leave.code : undefined
  )
  const balances = leave.balances.filter(({ type }) => type.active)
  const [typeId, setTypeId] = useState<string | null>(null)
  const [startsOn, setStartsOn] = useState("")
  const [lastDay, setLastDay] = useState("")
  const [part, setPart] = useState<HalfDay | null>(null)

  const chosen = balances.find(({ type }) => type.id === typeId)
  const endsOn = lastDay || startsOn
  const isOneDay = startsOn !== "" && startsOn === endsOn
  const dates = { startsOn, endsOn, halfDay: isOneDay ? part : null }
  const days =
    chosen && startsOn
      ? sumDays(
          leaveDaysByYear(dates, chosen.type.countsDaysOff, {
            weekend: leave.weekend,
            holidays: new Set(leave.holidays),
          })
        )
      : null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!typeId) return
    const note = readText(new FormData(event.currentTarget), "note")
    mutate(
      { typeId, ...dates, note: note.trim() || null },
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
      <FormSection title="Leave">
        <div className="sm:col-span-2">
          <FormField
            id="type"
            label="Leave type"
            help={chosen && balanceHelp(chosen)}
          >
            <Select
              items={balances.map(({ type }) => ({
                value: type.id,
                label: type.name,
              }))}
              value={typeId}
              onValueChange={(value) => {
                setTypeId(value)
                if (error) reset()
              }}
              required
            >
              <SelectTrigger id="type" className="w-full">
                <SelectValue placeholder="Choose a type" />
              </SelectTrigger>
              <SelectContent>
                {balances.map(({ type }) => (
                  <SelectItem key={type.id} value={type.id}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>
        <FormField
          id="startsOn"
          label="First day"
          problem={fieldProblem(
            error,
            "startsOn",
            `Choose a day from the last ${isForOther ? daysToEnter : 30} days or later.`
          )}
        >
          <Input
            id="startsOn"
            type="date"
            value={startsOn}
            onChange={(event) => setStartsOn(event.target.value)}
            required
          />
        </FormField>
        <FormField
          id="endsOn"
          label="Last day"
          help="Leave empty for a single day."
          problem={fieldProblem(
            error,
            "endsOn",
            "Choose a day after the first, within one year from now."
          )}
        >
          <Input
            id="endsOn"
            type="date"
            min={startsOn}
            value={lastDay}
            onChange={(event) => setLastDay(event.target.value)}
          />
        </FormField>
        {isOneDay && (
          <FormField id="halfDay" label="Part of the day">
            <Select items={partItems} value={part} onValueChange={setPart}>
              <SelectTrigger id="halfDay" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {partItems.map(({ value, label }) => (
                  <SelectItem key={label} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}
        <div className="sm:col-span-2">
          <FormField
            id="note"
            label="Note (optional)"
            help={
              isForOther
                ? "This person, their manager and HR can read this."
                : "Only your manager and HR can read this."
            }
          >
            <Input
              id="note"
              name="note"
              placeholder="Such as: Family wedding"
              maxLength={500}
              autoComplete="off"
            />
          </FormField>
        </div>
        {days !== null && (
          <p className="text-sm font-medium sm:col-span-2" role="status">
            {days === 0
              ? "These are all days off, so no leave is needed."
              : `This uses ${formatDays(days)}.`}
          </p>
        )}
      </FormSection>
      {isForOther && (
        <p className="text-sm text-muted-foreground">
          This is approved at once. The person and their manager get an email.
        </p>
      )}
      <FormFooter
        label={isForOther ? "Enter leave" : "Send request"}
        error={error}
        isPending={isPending || !typeId || days === 0}
        cancelTo={isForOther ? `/employees/${leave.code}/leave` : "/leave"}
      />
    </form>
  )
}

function balanceHelp({
  type,
  left,
  waiting,
}: EmployeeLeave["balances"][number]): string {
  const balance =
    left !== null &&
    `${formatDays(left)} left${waiting > 0 ? `, ${waiting} of them waiting for an answer` : ""}.`
  return [balance, type.instructions].filter(Boolean).join(" ")
}
