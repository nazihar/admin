import { useQuery } from "@tanstack/react-query"
import { PencilIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { YearPicker } from "@/components/date-pickers"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { RowCard } from "@/components/row-card"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import { useKept } from "@/hooks/use-kept"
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

/** The office holidays of a year, for everyone. HR changes them in Settings. */
export function HolidaysPage() {
  const isHr = useIsHr()
  const { data, error, refetch } = useQuery(holidaysQuery)
  // Without one it is the year that yearToShow finds.
  const [chosen, setChosen] = useKept<number | null>(
    (address) => Number(/^20\d\d$/.exec(address.get("year") ?? "")) || null,
    (year) => ({ year: year === null ? null : String(year) })
  )

  const today = officeToday()
  const year = chosen ?? yearToShow(data ?? [], today)
  const years = [yearOf(today), ...(data ?? []).map(({ date }) => yearOf(date))]
  const shown = data?.filter(({ date }) => yearOf(date) === year)

  const settingsLink = isHr && (
    <Link
      to="/settings/leave"
      className={cn(buttonVariants({ variant: "outline" }))}
    >
      <PencilIcon />
      Change holidays
    </Link>
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: "/leave", label: "My leave" }]}
        page="Holidays"
        about={
          !error && <ListCount count={shown?.length} one="day" many="days" />
        }
        actions={settingsLink}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          {data && (
            <TableBar
              view={
                <YearPicker
                  year={year}
                  first={Math.min(...years)}
                  last={Math.max(...years)}
                  onChange={setChosen}
                />
              }
            />
          )}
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
        </>
      )}
    </div>
  )
}
