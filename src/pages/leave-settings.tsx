import { useQuery } from "@tanstack/react-query"
import { Trash2Icon } from "lucide-react"
import { Link } from "react-router"

import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { SettingsBreadcrumb } from "@/components/settings-breadcrumb"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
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
      <SettingsBreadcrumb page="Leave" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <CardColumns>
          <LeaveTypes types={data.types} />
          <div className="flex min-w-0 flex-col gap-4">
            <WorkingWeek {...data} />
            <Holidays holidays={data.holidays} />
            <Balances />
          </div>
        </CardColumns>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <ListSkeleton title="Leave types" rows={5} />
          <DetailsSkeleton title="Working week" rows={2} />
        </Loading>
      )}
    </div>
  )
}

function CardLink({ to, children }: { to: string; children: string }) {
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

function LeaveTypes({ types }: { types: LeaveType[] }) {
  return (
    <ListCard
      title="Leave types"
      empty="Nothing here yet."
      action={<CardLink to="/settings/leave/types/new">Add type</CardLink>}
    >
      {types.map((type) => (
        <div role="listitem" key={type.id}>
          <Item
            variant="outline"
            size="sm"
            render={<Link to={`/settings/leave/types/${type.id}`} />}
          >
            <ItemContent className="min-w-0">
              <ItemTitle>{type.name}</ItemTitle>
              <ItemDescription>{daysOf(type)}</ItemDescription>
            </ItemContent>
            {!type.active && (
              <ItemActions>
                <Badge variant="secondary">Off</Badge>
              </ItemActions>
            )}
          </Item>
        </div>
      ))}
    </ListCard>
  )
}

function Balances() {
  return (
    <Card role="group" aria-label="Balances">
      <CardHeader className="border-b">
        <CardTitle>Balances</CardTitle>
        <CardAction className="flex gap-2">
          <CardLink to="/leave/balances">See all</CardLink>
          <CardLink to="/settings/leave/balances">Import</CardLink>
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
  const { mutate, error, isPending } = useChangeLeaveSettings()
  const thisYear = officeToday().slice(0, 4)
  const shown = holidays.filter(({ date }) => date >= thisYear)

  return (
    <>
      <ListCard
        title="Holidays"
        empty="No holidays from this year on."
        action={
          <CardLink to="/settings/leave/holidays/new">Add holiday</CardLink>
        }
      >
        {shown.map(({ date, name }) => (
          <div role="listitem" key={date}>
            <Item variant="outline" size="sm">
              <ItemContent className="min-w-0">
                <ItemTitle>{name}</ItemTitle>
                <ItemDescription>
                  {weekdays[new Date(date).getUTCDay()]}, {formatDate(date)}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${name}, ${formatDate(date)}`}
                  disabled={isPending}
                  onClick={() => mutate({ type: "removeHoliday", date })}
                >
                  <Trash2Icon />
                </Button>
              </ItemActions>
            </Item>
          </div>
        ))}
      </ListCard>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Not removed. Reload the page, then try again.
        </p>
      )}
    </>
  )
}
