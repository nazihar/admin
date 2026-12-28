import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { Link } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { leaveSettingsQuery, useChangeLeaveSettings } from "@/lib/api"
import { formatDate, weekdays } from "@/lib/format"
import { cn } from "@/lib/utils"
import type {
  Holiday,
  LeaveSettings,
  LeaveType,
} from "../../shared/leave-settings"
import { officeToday } from "../../shared/today"

export function LeaveSettingsPage() {
  const { data, error, refetch } = useQuery(leaveSettingsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Leave" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <>
          <LeaveTypes types={data.types} />
          <WorkingWeek {...data} />
          <Holidays holidays={data.holidays} />
          <Balances />
        </>
      ) : (
        <Loading>
          <LeaveTypes types={undefined} />
          <DetailsSkeleton title="Working week" rows={2} />
        </Loading>
      )}
    </div>
  )
}

function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      {children}
    </Link>
  )
}

function daysOf(type: LeaveType) {
  const { grant, daysPerYear, workDaysPerDay, mostDays } = type
  if (grant === "yearly") {
    return `${daysPerYear} days each calendar year${type.partFirstYear ? ", and a part of it for new people" : ""}`
  }
  if (grant === "earned") {
    return `1 day for every ${workDaysPerDay} days worked, up to ${mostDays} saved`
  }
  return "No fixed number of days"
}

const typeColumns: Column<LeaveType>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Days", isLong: true, cell: daysOf },
  {
    title: "Status",
    cell: ({ active }) => <StatusBadge status={active ? "on" : "off"} />,
  },
]

function LeaveTypes({ types }: { types: LeaveType[] | undefined }) {
  return (
    <TableSection
      title="Leave types"
      empty="No leave types yet"
      action={
        <CardLink to="/settings/leave/types/new">
          <PlusIcon />
          Add type
        </CardLink>
      }
      columns={typeColumns}
      rows={types}
      keyOf={({ id }) => id}
      linkTo={({ id }) => `/settings/leave/types/${id}`}
      card={(type) => (
        <RowCard
          to={`/settings/leave/types/${type.id}`}
          title={type.name}
          description={daysOf(type)}
          badge={<StatusBadge status={type.active ? "on" : "off"} />}
        />
      )}
    />
  )
}

function Balances() {
  return (
    <Card role="group" aria-label="Balances">
      <CardHeader className="border-b">
        <CardTitle>Balances</CardTitle>
        <CardAction className="flex gap-2">
          <CardLink to="/leave/team">See all</CardLink>
          <CardLink to="/settings/leave/balances">
            <UploadIcon />
            Import
          </CardLink>
        </CardAction>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Set how many days everyone has left from an Excel file, such as when you
        start using this tool.
      </CardContent>
    </Card>
  )
}

function WorkingWeek({ weekend, startsOn }: LeaveSettings) {
  const rows = [
    ["Weekend", weekend.map((day) => weekdays[day]).join(", ") || "None"],
    ["Leave is counted from", formatDate(startsOn)],
  ]
  return (
    <Card role="group" aria-label="Working week">
      <CardHeader className="border-b">
        <CardTitle>Working week</CardTitle>
        <CardAction>
          <CardLink to="/settings/leave/week">Change</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function Holidays({ holidays }: { holidays: Holiday[] }) {
  const { mutate, error, isPending, reset } = useChangeLeaveSettings()
  const [asked, setAsked] = useState<Holiday>()
  const [isAsking, setIsAsking] = useState(false)
  const thisYear = officeToday().slice(0, 4)
  const shown = holidays.filter(({ date }) => date >= thisYear)

  const weekdayOf = (date: string) => weekdays[new Date(date).getUTCDay()]
  const close = () => {
    setIsAsking(false)
    reset()
  }
  const removeButton = (holiday: Holiday) => (
    <Button
      variant="outline"
      size="icon-sm"
      aria-label={`Remove ${holiday.name}, ${formatDate(holiday.date)}`}
      onClick={() => {
        setAsked(holiday)
        setIsAsking(true)
      }}
    >
      <Trash2Icon />
    </Button>
  )

  return (
    <>
      <TableSection
        title="Holidays"
        empty="No holidays from this year on"
        action={
          <CardLink to="/settings/leave/holidays/new">
            <PlusIcon />
            Add holiday
          </CardLink>
        }
        columns={[
          {
            title: "Name",
            isLong: true,
            cell: ({ name }) => <span className="font-medium">{name}</span>,
          },
          { title: "Date", cell: ({ date }) => formatDate(date) },
          { title: "Day", from: "medium", cell: ({ date }) => weekdayOf(date) },
          { title: "Actions", isActions: true, cell: removeButton },
        ]}
        rows={shown}
        keyOf={({ date }) => date}
        linkTo={() => null}
        card={(holiday) => (
          <RowCard
            title={holiday.name}
            description={`${weekdayOf(holiday.date)}, ${formatDate(holiday.date)}`}
            badge={removeButton(holiday)}
          />
        )}
      />
      {asked && (
        <AskDialog
          isOpen={isAsking}
          close={close}
          title={`Remove ${asked.name}?`}
          no="Keep it"
          yes="Remove holiday"
          problem={error && "Not removed. Reload the page, then try again."}
          isPending={isPending}
          onYes={() =>
            mutate(
              { type: "removeHoliday", date: asked.date },
              { onSuccess: close }
            )
          }
        >
          {formatDate(asked.date)} becomes a normal day for everyone. Leave that
          includes it is counted again.
        </AskDialog>
      )}
    </>
  )
}
