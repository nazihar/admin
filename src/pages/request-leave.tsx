import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams, useSearchParams } from "react-router"

import { DateInput } from "@/components/date-input"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
  yearOf,
  type HalfDay,
} from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

const partItems: { value: HalfDay | null; label: string }[] = [
  { value: null, label: "Whole day" },
  ...halfDays.map((value) => ({ value, label: halfDayLabels[value] })),
]

export function RequestLeavePage() {
  const [address] = useSearchParams()

  return (
    <Modal title="Request leave" parent="/leave">
      <OwnLeaveForm date={address.get("date")} cancelTo="/leave" />
    </Modal>
  )
}

/** Where people ask for their own leave. */
export function OwnLeaveForm({
  date,
  cancelTo,
}: {
  date?: string | null
  cancelTo: string
}) {
  const { data: me } = useQuery(meQuery)
  const code = me?.employee?.code
  const { data, error, refetch } = useQuery({
    ...employeeLeaveQuery(code ?? ""),
    enabled: code !== undefined,
  })

  if (error || (me && !me.employee)) {
    return (
      <LoadProblem
        error={error ?? new Refused({ error: "not_allowed" })}
        retry={refetch}
      />
    )
  }
  if (!data) {
    return (
      <Loading>
        <FormSkeleton fields={4} />
      </Loading>
    )
  }
  return <LeaveForm leave={data} date={date} cancelTo={cancelTo} />
}

/** Where HR writes down leave for someone else. */
export function EnterLeavePage() {
  const { code = "" } = useParams()
  const [address] = useSearchParams()
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))

  return (
    <Modal title="Enter leave" parent={`/employees/${code}/leave`}>
      {error || (data && !data.canCorrect) ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      ) : data ? (
        <>
          <PersonName name={data.fullName} code={data.code} />
          <LeaveForm
            leave={data}
            date={address.get("date")}
            cancelTo={`/employees/${code}/leave`}
            isForOther
          />
        </>
      ) : (
        <Loading>
          <FormSkeleton fields={4} />
        </Loading>
      )}
    </Modal>
  )
}

function LeaveForm({
  leave,
  date,
  cancelTo,
  isForOther = false,
}: {
  leave: EmployeeLeave
  /** The first day, when it is known already. */
  date?: string | null
  cancelTo: string
  /** HR enters it, so it is approved at once. */
  isForOther?: boolean
}) {
  const goTo = useLeave()
  const { mutate, error, isPending, reset } = useRequestLeave(
    isForOther ? leave.code : undefined
  )
  const balances = leave.balances.filter(({ type }) => type.active)
  const [typeId, setTypeId] = useState<string | null>(null)
  const [startsOn, setStartsOn] = useState(date ?? "")
  const [lastDay, setLastDay] = useState("")
  const [part, setPart] = useState<HalfDay | null>(null)

  const chosen = balances.find(({ type }) => type.id === typeId)
  const endsOn = lastDay || startsOn
  const isOneDay = startsOn !== "" && startsOn === endsOn
  const inOtherYears = useOtherYears(leave.code, startsOn, endsOn)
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
    if (!typeId || days === 0) return
    const note = readText(new FormData(event.currentTarget), "note")
    mutate(
      { typeId, ...dates, note: note.trim() || null },
      {
        onSuccess: ({ id }) =>
          goTo(`/${isForOther ? "approvals" : "requests"}/${id}`),
      }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title={isForOther ? "Enter leave" : "Request leave"}>
        <div className="sm:col-span-2">
          <FormField
            id="type"
            label="Leave type"
            help={chosen && balanceHelp(chosen, inOtherYears)}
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
          <DateInput
            id="startsOn"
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
          <DateInput
            id="endsOn"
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
              placeholder={
                isForOther
                  ? "Anything their manager should know"
                  : "Anything your manager should know"
              }
              maxLength={500}
              autoComplete="off"
            />
          </FormField>
        </div>
        {days === 0 && (
          <FieldError className="sm:col-span-2">
            These are all days off, so no leave is needed.
          </FieldError>
        )}
        {days !== null && days > 0 && (
          <p className="text-sm font-medium sm:col-span-2" role="status">
            This uses {formatDays(days)}.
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
        isPending={isPending}
        cancelTo={cancelTo}
      />
    </Form>
  )
}

type Balances = EmployeeLeave["balances"]
type YearBalances = { year: number; balances: Balances }[]

/**
 * The balances of the years of the leave, if any of it is not in this year.
 * Empty for leave in this year.
 */
function useOtherYears(
  code: string,
  startsOn: string,
  endsOn: string
): YearBalances {
  const thisYear = yearOf(officeToday())
  const [first, last] = [startsOn, endsOn].map((date) => {
    const year = date ? yearOf(date) : thisYear
    // Someone may still be typing, and other years are refused anyway.
    return Math.abs(year - thisYear) > 1 ? thisYear : year
  })
  const isNeeded = first !== thisYear || last !== thisYear
  const start = useQuery({
    ...employeeLeaveQuery(code, first),
    enabled: isNeeded,
  })
  const end = useQuery({ ...employeeLeaveQuery(code, last), enabled: isNeeded })
  if (!isNeeded) return []
  return [
    ...(start.data ? [{ year: first, balances: start.data.balances }] : []),
    ...(end.data && last !== first
      ? [{ year: last, balances: end.data.balances }]
      : []),
  ]
}

function daysLeft({ left, waiting }: Balances[number], year?: number) {
  if (left === null) return null
  return [
    `${formatDays(left)} left`,
    year && ` in ${year}`,
    waiting > 0 && `, ${waiting} of them waiting for an answer`,
    ".",
  ]
    .filter(Boolean)
    .join("")
}

function balanceHelp(chosen: Balances[number], otherYears: YearBalances) {
  const { type } = chosen
  // Earned days carry over, so they are the same in every year.
  const years =
    type.grant === "yearly"
      ? otherYears.flatMap(({ year, balances }) => {
          const balance = balances.find((other) => other.type.id === type.id)
          return balance ? [daysLeft(balance, year)] : []
        })
      : []
  return [...(years.length > 0 ? years : [daysLeft(chosen)]), type.instructions]
    .filter(Boolean)
    .join(" ")
}
