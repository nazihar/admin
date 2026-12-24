import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { AwayItem } from "@/components/away-item"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { leaveMonthQuery, useIsHr } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { officeToday } from "../../shared/today"

// The calendar works with dates in this computer's own time zone.
const toDay = (date: string) => new Date(`${date}T00:00:00`)
const toDate = (day: Date) =>
  [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-")

export function LeaveCalendarPage() {
  const isHr = useIsHr()
  const today = officeToday()
  const [date, setDate] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const { data, error, refetch } = useQuery(leaveMonthQuery(month))

  const awayOn = (on: string) =>
    data?.away.filter(({ startsOn, endsOn }) => startsOn <= on && on <= endsOn)
  const holidayOn = (on: string) =>
    data?.holidays.find((holiday) => holiday.date === on)
  const holiday = holidayOn(date)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/leave" />}>Leave</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Who is away</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <p className="text-sm text-muted-foreground">
        {isHr ? "Everyone's leave." : "Your team's leave."} A dot marks a day
        when someone is away, and holidays are red.
      </p>
      <div className="grid items-start gap-4 md:grid-cols-[auto_1fr]">
        <Card>
          <CardContent className="flex justify-center">
            <Calendar
              mode="single"
              required
              className="p-0 [--cell-size:--spacing(9)]"
              today={toDay(today)}
              selected={toDay(date)}
              onSelect={(day) => {
                setDate(toDate(day))
                setMonth(toDate(day).slice(0, 7))
              }}
              month={toDay(`${month}-01`)}
              onMonthChange={(first) => {
                setMonth(toDate(first).slice(0, 7))
                setDate(toDate(first))
              }}
              modifiers={{
                away: (day) => (awayOn(toDate(day))?.length ?? 0) > 0,
                holiday: (day) => holidayOn(toDate(day)) !== undefined,
              }}
              modifiersClassNames={{
                away: "after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:z-20 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-current has-data-[selected-single=true]:after:bg-primary-foreground",
                holiday: "text-destructive",
              }}
            />
          </CardContent>
        </Card>
        {error ? (
          <LoadProblem error={error} retry={refetch} />
        ) : data ? (
          <ListCard
            title={
              holiday
                ? `${formatDate(date)}, ${holiday.name}`
                : formatDate(date)
            }
            empty="Nobody is on leave."
          >
            {awayOn(date)?.map((away) => (
              <AwayItem key={away.requestId} away={away} />
            ))}
          </ListCard>
        ) : (
          <Skeleton className="h-32" aria-label="Loading" />
        )}
      </div>
    </div>
  )
}
