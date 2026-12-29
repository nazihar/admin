import { useQuery } from "@tanstack/react-query"
import { PencilIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { YearPicker } from "@/components/date-pickers"
import { ImportLink } from "@/components/import-link"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { buttonVariants } from "@/components/ui/button"
import { useIsPhone } from "@/hooks/use-is-phone"
import { holidaysQuery, useIsHr } from "@/lib/api"
import { formatDays, formatLeave, weekdays } from "@/lib/format"
import { joinHolidays, yearToShow, type HolidayPeriod } from "@/lib/holidays"
import { cn } from "@/lib/utils"
import { yearOf } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

const weekdayOf = (date: string) => weekdays[new Date(date).getUTCDay()]

const datesOf = ({ startsOn, endsOn }: HolidayPeriod) =>
  formatLeave({ startsOn, endsOn, halfDay: null })

const weekdaysOf = ({ startsOn, endsOn }: HolidayPeriod) =>
  startsOn === endsOn
    ? weekdayOf(startsOn)
    : `${weekdayOf(startsOn)} to ${weekdayOf(endsOn)}`

const columns: Column<HolidayPeriod>[] = [
  {
    title: "Name",
    isLong: true,
    cell: ({ name }) => <span className="font-medium">{name}</span>,
  },
  { title: "Date", cell: datesOf },
  { title: "Day", from: "medium", cell: weekdaysOf },
  { title: "Length", cell: ({ days }) => formatDays(days) },
]

/** The chosen year, or else the one with the next holiday. */
type Chosen = { chosen: number | null }

function useHolidays(chosen: number | null) {
  const { data, error, refetch } = useQuery(holidaysQuery)
  const today = officeToday()
  const year = chosen ?? yearToShow(data ?? [], today)
  return {
    error,
    refetch,
    year,
    years: [yearOf(today), ...(data ?? []).map(({ date }) => yearOf(date))],
    shown: data?.filter(({ date }) => yearOf(date) === year),
  }
}

/** What HR can do there. A phone has these behind the page's "…". */
export const HolidayButtons = () => (
  <>
    <ImportLink to="/leave/holidays/import" />
    <Link
      to="/settings/leave"
      className={cn(buttonVariants({ variant: "outline" }))}
    >
      <PencilIcon />
      Change holidays
    </Link>
  </>
)

/** Beside the tabs: the year, and for HR the way to change its holidays. */
export function HolidayBar({
  chosen,
  onChoose,
}: Chosen & { onChoose: (year: number) => void }) {
  const isHr = useIsHr()
  const isPhone = useIsPhone()
  const { error, shown, year, years } = useHolidays(chosen)
  if (error) return null

  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <ListCount count={shown?.length} one="day" many="days" />
      <YearPicker
        year={year}
        first={Math.min(...years)}
        last={Math.max(...years)}
        onChange={onChoose}
      />
      {isHr && !isPhone && <HolidayButtons />}
    </div>
  )
}

/** The office holidays of a year, for everyone. HR changes them in Settings. */
export function Holidays({ chosen }: Chosen) {
  const { error, refetch, shown, year } = useHolidays(chosen)
  if (error) return <LoadProblem error={error} retry={refetch} />

  return (
    <DataTable
      label={`Holidays in ${year}`}
      columns={columns}
      rows={shown && joinHolidays(shown)}
      keyOf={({ startsOn }) => startsOn}
      linkTo={() => null}
      card={(holiday) => (
        <RowCard
          title={holiday.name}
          description={`${datesOf(holiday)}, ${weekdaysOf(holiday)}`}
          badge={
            <span className="text-sm text-muted-foreground">
              {formatDays(holiday.days)}
            </span>
          }
        />
      )}
      empty={{
        title: `No holidays for ${year} yet`,
        help: "They show here once HR adds them.",
      }}
    />
  )
}
