import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { CorrectionFields } from "@/components/correction-fields"
import { FacetedFilter } from "@/components/faceted-filter"
import { Form } from "@/components/form"
import { FormFooter } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import {
  attendanceTeamQuery,
  meQuery,
  Refused,
  useCorrectTeam,
  useIsHr,
} from "@/lib/api"
import { statusOf } from "@/lib/attendance-words"
import { formatCount } from "@/lib/format"
import { readCorrection } from "@/lib/read-correction"
import { badgeTones, statuses } from "@/lib/status"
import { daysToEnter, type AttendanceTeam } from "../../shared/attendance"
import { addDays } from "../../shared/leave-days"
import type { CorrectionKind } from "../../shared/requests"
import { officeToday } from "../../shared/today"

type Person = AttendanceTeam["people"][number]

/** Where HR corrects a day for many people, such as when the device was off. */
export function CorrectTeamPage() {
  const isHr = useIsHr()
  const { data: me, refetch } = useQuery(meQuery)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/attendance/team" />}>
              Everyone
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Correct a day</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {!me ? (
        <Skeleton className="h-64" aria-label="Loading" />
      ) : isHr ? (
        <TeamForm ownCode={me.employee?.code} />
      ) : (
        <LoadProblem
          error={new Refused({ error: "not_allowed" })}
          retry={refetch}
        />
      )}
    </div>
  )
}

/** A failed device leaves people without punches, or with only one. */
const needsCorrection = ({ day }: Person) =>
  day.result === "absent" || day.result === "missing"

function TeamForm({ ownCode }: { ownCode: string | undefined }) {
  const navigate = useNavigate()
  const [address] = useSearchParams()
  const today = officeToday()
  const [kind, setKind] = useState<CorrectionKind>("times")
  const [date, setDate] = useState(address.get("date") ?? today)
  const [departments, setDepartments] = useState<string[]>([])
  const [dayStatuses, setDayStatuses] = useState<string[]>([])
  /** Only what HR clicked. The rest follows from the day. */
  const [clicked, setClicked] = useState<Record<string, boolean>>({})
  const {
    data,
    error: loadError,
    refetch,
  } = useQuery(attendanceTeamQuery(date))
  const { mutate, error, isPending, reset } = useCorrectTeam()
  const [isSent, setIsSent] = useState(false)

  // Nobody corrects their own day.
  const people = (data?.people ?? []).filter(
    ({ employee }) => employee.code !== ownCode
  )
  const shown = people.filter(
    ({ department, day }) =>
      (departments.length === 0 || departments.includes(department)) &&
      (dayStatuses.length === 0 || dayStatuses.includes(statusOf(day)))
  )
  const canChoose = shown.filter(({ isWaiting }) => !isWaiting)
  const isChosen = (person: Person) =>
    clicked[person.employee.code] ?? needsCorrection(person)
  // Whoever a filter hides is left out, so HR sees everyone who is changed.
  const chosen = canChoose.filter(isChosen)
  const isWaiting = error instanceof Refused && error.code === "already_pending"

  const count = (of: (person: Person) => string) => {
    const counts = new Map<string, number>()
    for (const person of people) {
      counts.set(of(person), (counts.get(of(person)) ?? 0) + 1)
    }
    return [...counts]
  }
  const choose = (who: Person[], value: boolean) =>
    setClicked((earlier) => ({
      ...earlier,
      ...Object.fromEntries(who.map(({ employee }) => [employee.code, value])),
    }))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSent(true)
    if (chosen.length === 0) return
    mutate(
      {
        codes: chosen.map(({ employee }) => employee.code),
        correction: readCorrection(new FormData(event.currentTarget), kind),
      },
      { onSuccess: () => void navigate(`/attendance/team?date=${date}`) }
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
      <CorrectionFields
        kind={kind}
        onKindChange={setKind}
        error={error}
        firstDay={addDays(today, -daysToEnter)}
        lastDay={today}
        dayHelp={`From the last ${daysToEnter} days.`}
        dayInput={{
          value: date,
          onChange: (event) => {
            setDate(event.target.value)
            setClicked({})
          },
        }}
        readers="These people, their managers"
        isForOthers
        isOneDay
      />
      <Card role="group" aria-label="People">
        <CardHeader className="border-b">
          <CardTitle>People</CardTitle>
          <CardDescription>
            Absent people and those with a missing punch are already chosen.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <FacetedFilter
              title="Department"
              options={count(({ department }) => department)
                .sort(([one], [other]) => one.localeCompare(other))
                .map(([name, count]) => ({ value: name, label: name, count }))}
              selected={departments}
              onChange={setDepartments}
            />
            <FacetedFilter
              title="Status"
              options={count(({ day }) => statusOf(day)).map(
                ([status, count]) => {
                  const { label, tone } =
                    statuses[status as keyof typeof statuses]
                  return {
                    value: status,
                    label,
                    count,
                    badgeClassName: badgeTones[tone],
                  }
                }
              )}
              selected={dayStatuses}
              onChange={setDayStatuses}
            />
            {(departments.length > 0 || dayStatuses.length > 0) && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDepartments([])
                  setDayStatuses([])
                }}
              >
                Reset
                <XIcon />
              </Button>
            )}
          </div>
          {date === "" ? (
            <p className="text-sm text-muted-foreground">Choose a day first.</p>
          ) : loadError ? (
            <LoadProblem error={loadError} retry={refetch} />
          ) : !data ? (
            <Skeleton className="h-32" aria-label="Loading" />
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {people.length > 0
                ? "Nobody matches these filters."
                : "Nobody's attendance is counted on this day."}
            </p>
          ) : (
            <>
              <Field orientation="horizontal">
                <Checkbox
                  id="everyone"
                  checked={
                    canChoose.length > 0 && chosen.length === canChoose.length
                  }
                  disabled={canChoose.length === 0}
                  onCheckedChange={(checked) => choose(canChoose, checked)}
                />
                <FieldLabel htmlFor="everyone">
                  Everyone in this list
                </FieldLabel>
              </Field>
              {shown.map((person) => {
                const { employee, day, isWaiting } = person
                return (
                  <Field key={employee.code} orientation="horizontal">
                    <Checkbox
                      id={employee.code}
                      checked={!isWaiting && isChosen(person)}
                      disabled={isWaiting}
                      onCheckedChange={(checked) => choose([person], checked)}
                    />
                    <FieldLabel
                      htmlFor={employee.code}
                      className="min-w-0 flex-wrap"
                    >
                      <PersonName
                        name={employee.fullName}
                        code={employee.code}
                      />
                      {isWaiting && (
                        <span className="font-normal text-muted-foreground">
                          Has a request that waits
                        </span>
                      )}
                    </FieldLabel>
                    <StatusBadge status={statusOf(day)} />
                  </Field>
                )
              })}
            </>
          )}
          {isSent && chosen.length === 0 && (
            <FieldError>Choose at least one person.</FieldError>
          )}
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">
        This is approved at once. People see it under their notifications, but
        get no email.
      </p>
      {isWaiting && (
        <p role="alert" className="text-right text-sm text-destructive">
          Not saved. Someone just asked for a change on this day. Reload the
          page, then try again.
        </p>
      )}
      <FormFooter
        label={
          chosen.length > 0
            ? `Correct ${formatCount(chosen.length, "person", "people")}`
            : "Correct"
        }
        error={isWaiting ? null : error}
        isPending={isPending}
        cancelTo={`/attendance/team?date=${date}`}
      />
    </Form>
  )
}
