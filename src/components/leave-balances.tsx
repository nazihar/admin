import { useQuery } from "@tanstack/react-query"

import { DataTable, type Column } from "@/components/data-table"
import { YearPicker } from "@/components/date-pickers"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { TableBar } from "@/components/table-bar"
import { useFilters } from "@/hooks/use-filters"
import { useKept } from "@/hooks/use-kept"
import { allows, choices } from "@/lib/address-filters"
import { employeeLeaveQuery } from "@/lib/api"
import { formatDate, formatDays, formatLeave } from "@/lib/format"
import { leaveEntryLabels } from "@/lib/labels"
import type { LeaveBalance, LeaveEntry } from "../../shared/leave"
import { yearOf } from "../../shared/leave-days"
import { officeToday } from "../../shared/today"

/** So that an empty cell doesn't look like something is missing. */
const nothing = <span className="text-muted-foreground">–</span>

const rulesOf = ({ type, left }: LeaveBalance) =>
  left === null
    ? "HR decides the number of days"
    : type.grant === "earned"
      ? "Unused days carry over"
      : "For this calendar year"

const waitingOf = ({ waiting }: LeaveBalance) =>
  waiting > 0 ? formatDays(waiting) : nothing

const balanceColumns: Column<LeaveBalance>[] = [
  {
    title: "Leave type",
    cell: ({ type }) => <span className="font-medium">{type.name}</span>,
  },
  {
    title: "Days left",
    cell: ({ left }) => (left === null ? nothing : formatDays(left)),
  },
  { title: "Waiting for an answer", cell: waitingOf },
  { title: "How it works", from: "medium", isLong: true, cell: rulesOf },
]

/** What a person has left of each leave type. */
export function LeaveBalances({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))
  if (error) return <LoadProblem error={error} retry={refetch} />

  return (
    <DataTable
      label="Balances"
      columns={balanceColumns}
      rows={data?.balances}
      keyOf={({ type }) => type.id}
      linkTo={() => null}
      card={(balance) => (
        <RowCard
          title={balance.type.name}
          description={
            <>
              {rulesOf(balance)}
              {balance.waiting > 0 && (
                <>
                  <br />
                  {waitingOf(balance)} waiting for an answer
                </>
              )}
            </>
          }
          badge={
            balance.left !== null && (
              <span className="text-sm font-medium">
                {formatDays(balance.left)}
              </span>
            )
          }
        />
      )}
      empty={{ title: "No leave types yet" }}
    />
  )
}

const daysOf = ({ days }: LeaveEntry) => (days > 0 ? `+${days}` : days)
const datesOf = ({ leave, date }: LeaveEntry) =>
  leave ? formatLeave({ ...leave, halfDay: null }) : formatDate(date)
const linkOf = ({ leave }: LeaveEntry) =>
  leave && `/requests/${leave.requestId}`
const firstDayOf = ({ leave, date }: LeaveEntry) => leave?.startsOn ?? date

const historyColumns: Column<LeaveEntry>[] = [
  {
    title: "What happened",
    isLink: true,
    cell: ({ kind }) => leaveEntryLabels[kind],
  },
  { title: "Leave type", cell: ({ typeName }) => typeName },
  { title: "Date", cell: datesOf },
  { title: "Note", from: "medium", isLong: true, cell: ({ note }) => note },
  { title: "Days", isNumber: true, cell: daysOf },
]

const rules = { types: choices("type") }

/** How the balances came about, one year at a time. */
export function LeaveHistory({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const thisYear = yearOf(officeToday())
  const [year, setYear] = useKept(
    // Holidays has a year of its own.
    (address) =>
      Number(/^20\d\d$/.exec(address.get("history") ?? "")) || thisYear,
    (year) => ({ history: year === thisYear ? null : String(year) })
  )
  if (error) return <LoadProblem error={error} retry={refetch} />

  const years = [
    year,
    thisYear,
    ...(data?.history ?? []).map((entry) => yearOf(firstDayOf(entry))),
  ]
  const ofYear = data?.history
    .filter((entry) => yearOf(firstDayOf(entry)) === year)
    .sort((one, other) => firstDayOf(other).localeCompare(firstDayOf(one)))
  const types = [
    ...new Set([
      ...(data?.history ?? []).map(({ typeName }) => typeName),
      ...filters.types,
    ]),
  ].sort()

  return (
    <>
      <TableBar
        isFiltered={isFiltered}
        onReset={reset}
        view={
          <YearPicker
            year={year}
            first={Math.min(...years)}
            last={Math.max(...years)}
            onChange={setYear}
          />
        }
      >
        <FacetedFilter
          title="Leave type"
          options={types.map((name) => ({
            value: name,
            label: name,
            count: ofYear?.filter(({ typeName }) => typeName === name).length,
          }))}
          selected={filters.types}
          onChange={(types) => change({ types })}
        />
      </TableBar>
      <DataTable
        label={`History of ${year}`}
        columns={historyColumns}
        rows={ofYear?.filter(({ typeName }) => allows(filters.types, typeName))}
        keyOf={({ id }) => id}
        linkTo={linkOf}
        card={(entry) => (
          <RowCard
            to={linkOf(entry)}
            title={leaveEntryLabels[entry.kind]}
            description={
              <>
                {entry.typeName}, {datesOf(entry)}
                {entry.note && (
                  <>
                    <br />
                    {entry.note}
                  </>
                )}
              </>
            }
            badge={
              <span className="text-sm tabular-nums">{daysOf(entry)}</span>
            }
          />
        )}
        empty={
          ofYear && ofYear.length > 0
            ? {
                title: "Nothing matches",
                action: <ResetFilters onReset={reset} />,
              }
            : { title: `Nothing in ${year}` }
        }
      />
    </>
  )
}
