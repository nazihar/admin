import { Link } from "react-router"

import { useKept } from "@/hooks/use-kept"
import { MonthPicker } from "@/components/date-pickers"
import { ListCard } from "@/components/list-card"
import { Loading } from "@/components/skeletons"
import { TaskCard, type Other } from "@/components/task-list"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent } from "@/components/ui/card"
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useMediaQuery } from "@/hooks/use-media-query"
import { toDate, toDay, weeksOf } from "@/lib/calendar-days"
import { formatCount, formatDate, weekdays } from "@/lib/format"
import { badgeTones, statuses, taskStatus } from "@/lib/status"
import { isOverdue } from "@/lib/task-words"
import { cn } from "@/lib/utils"
import type { TaskSummary } from "../../shared/tasks"
import { officeToday } from "../../shared/today"

type CalendarProps = {
  /** The tasks that the filters leave. Left out while they load. */
  tasks: TaskSummary[] | undefined
  linkTo: (task: TaskSummary) => string
  /** Whom a card on a phone names. */
  other: Other
}

/** Whether something in the address is a date, such as "2026-03-10". */
const isDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))

/** When tasks are due: a month with their titles, and with dots on a phone. */
export function TaskCalendar({ tasks, linkTo, other }: CalendarProps) {
  const isPhone = useMediaQuery("(max-width: 767px)")
  const today = officeToday()
  const [date, setDate] = useKept(
    (address) => {
      const day = address.get("day") ?? ""
      return isDay(day) ? day : today
    },
    (day) => ({ day: day === today ? null : day })
  )

  if (!tasks) {
    return (
      <Loading>
        <Skeleton className="h-96 rounded-lg" />
      </Loading>
    )
  }
  const undated = tasks.filter(({ dueOn }) => dueOn === null).length
  const dueOn = (day: string) => tasks.filter((task) => task.dueOn === day)
  const parts = { date, setDate, dueOn, linkTo, today }

  return (
    <>
      {isPhone ? <Phone {...parts} other={other} /> : <Month {...parts} />}
      {undated > 0 && (
        <p className="text-sm text-muted-foreground">
          {formatCount(undated, "task has", "tasks have")} no date, and{" "}
          {undated === 1 ? "is" : "are"} only in the list.
        </p>
      )}
    </>
  )
}

type PartProps = {
  date: string
  setDate: (date: string) => void
  dueOn: (day: string) => TaskSummary[]
  linkTo: (task: TaskSummary) => string
  today: string
}

/** How far ahead the month can be chosen. */
const yearsAhead = 2

function Month({ date, setDate, dueOn, linkTo, today }: PartProps) {
  const month = date.slice(0, 7)
  return (
    <>
      <MonthPicker
        month={month}
        last={`${Number(today.slice(0, 4)) + yearsAhead}-12`}
        onChange={(next) => setDate(`${next}-01`)}
      />
      <div className="overflow-hidden rounded-lg border bg-card">
        <table aria-label="Calendar" className="w-full table-fixed text-sm">
          <thead className="bg-muted">
            <tr>
              {weekdays.map((day) => (
                <th key={day} scope="col" className="p-2 text-left">
                  <abbr title={day} className="no-underline">
                    {day.slice(0, 3)}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week) => (
              <tr key={week[0]} className="divide-x border-t">
                {week.map((day) => (
                  <td
                    key={day}
                    className={cn(
                      "h-28 p-1 align-top",
                      !day.startsWith(month) && "bg-muted/40"
                    )}
                  >
                    <Day
                      day={day}
                      isToday={day === today}
                      isOutside={!day.startsWith(month)}
                      tasks={dueOn(day)}
                      linkTo={linkTo}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** As many as fit in a day. The others open from a button. */
const mostInDay = 3

function Day({
  day,
  isToday,
  isOutside,
  tasks,
  linkTo,
}: {
  day: string
  isToday: boolean
  isOutside: boolean
  tasks: TaskSummary[]
  linkTo: (task: TaskSummary) => string
}) {
  // A button takes the last place, so it always stands for two or more.
  const shown = tasks.length > mostInDay ? mostInDay - 1 : mostInDay
  const hidden = tasks.length - shown

  return (
    <div className="flex flex-col gap-1">
      <time
        dateTime={day}
        aria-current={isToday ? "date" : undefined}
        className={cn(
          "flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
          isOutside && "text-muted-foreground",
          isToday && "bg-primary font-semibold text-primary-foreground"
        )}
      >
        {Number(day.slice(8))}
      </time>
      {tasks.slice(0, shown).map((task) => (
        <DayTask key={task.id} task={task} to={linkTo(task)} />
      ))}
      {hidden > 0 && (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                size="xs"
                className="w-full justify-start px-1.5"
              />
            }
          >
            {hidden} more
          </PopoverTrigger>
          <PopoverContent>
            <PopoverTitle>{formatDate(day)}</PopoverTitle>
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {tasks.map((task) => (
                <DayTask key={task.id} task={task} to={linkTo(task)} />
              ))}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

function DayTask({ task, to }: { task: TaskSummary; to: string }) {
  const { label, tone } =
    statuses[
      isOverdue(task, officeToday()) ? "overdue" : taskStatus[task.status]
    ]
  const doer = task.assignee?.fullName ?? task.team?.toUpperCase()

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to={to}
            className={cn(
              "block truncate rounded-sm px-1.5 py-0.5 text-xs font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
              badgeTones[tone]
            )}
          />
        }
      >
        {task.title}
      </TooltipTrigger>
      <TooltipContent>
        {task.title}. {doer}, {label.toLowerCase()}
      </TooltipContent>
    </Tooltip>
  )
}

function Phone({
  date,
  setDate,
  dueOn,
  linkTo,
  today,
  other,
}: PartProps & { other: Other }) {
  return (
    <>
      <Card>
        <CardContent className="flex justify-center">
          <Calendar
            mode="single"
            required
            buttonVariant="outline"
            className="p-0 [--cell-size:--spacing(9)]"
            today={toDay(today)}
            selected={toDay(date)}
            onSelect={(day) => setDate(toDate(day))}
            month={toDay(`${date.slice(0, 7)}-01`)}
            onMonthChange={(first) => setDate(toDate(first))}
            modifiers={{ due: (day) => dueOn(toDate(day)).length > 0 }}
            modifiersClassNames={{
              due: "after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:z-20 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-current has-data-[selected-single=true]:after:bg-primary-foreground",
            }}
          />
        </CardContent>
      </Card>
      <ListCard title={formatDate(date)} empty="Nothing is due">
        {dueOn(date).map((task) => (
          <TaskCard key={task.id} task={task} other={other} to={linkTo(task)} />
        ))}
      </ListCard>
    </>
  )
}
