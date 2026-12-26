import { useQuery } from "@tanstack/react-query"

import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { Loading } from "@/components/skeletons"
import { TableSection } from "@/components/table-section"
import { employeeLeaveQuery } from "@/lib/api"
import { formatDate, formatDays, formatLeave } from "@/lib/format"
import { leaveEntryLabels } from "@/lib/labels"
import type { LeaveBalance, LeaveEntry } from "../../shared/leave"

/** What a person has left of each leave type, and how it came about. */
export function LeaveBalances({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!data) return <BalancesSkeleton />
  return <Tables balances={data.balances} />
}

export function BalancesSkeleton() {
  return (
    <Loading>
      <Tables balances={undefined} />
    </Loading>
  )
}

const rulesOf = ({ type, left }: LeaveBalance) =>
  left === null
    ? "HR decides the number of days"
    : type.grant === "earned"
      ? "Unused days carry over"
      : "For this calendar year"

const waitingOf = ({ waiting }: LeaveBalance) =>
  waiting > 0 && formatDays(waiting)

const balanceColumns: Column<LeaveBalance>[] = [
  {
    title: "Leave type",
    cell: ({ type }) => <span className="font-medium">{type.name}</span>,
  },
  {
    title: "Days left",
    cell: ({ left }) => left !== null && formatDays(left),
  },
  { title: "Waiting for an answer", cell: waitingOf },
  { title: "How it works", from: "medium", isLong: true, cell: rulesOf },
]

type HistoryRow = LeaveEntry & { typeName: string }

const daysOf = ({ days }: LeaveEntry) => (days > 0 ? `+${days}` : days)
const datesOf = ({ leave, date }: LeaveEntry) =>
  leave ? formatLeave({ ...leave, halfDay: null }) : formatDate(date)
const linkOf = ({ leave }: LeaveEntry) =>
  leave && `/requests/${leave.requestId}`
const firstDayOf = ({ leave, date }: LeaveEntry) => leave?.startsOn ?? date

const historyColumns: Column<HistoryRow>[] = [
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

function Tables({ balances }: { balances: LeaveBalance[] | undefined }) {
  const history = balances
    ?.flatMap(({ type, entries }) =>
      entries.map((entry) => ({ ...entry, typeName: type.name }))
    )
    .sort((one, other) => firstDayOf(other).localeCompare(firstDayOf(one)))

  return (
    <>
      <TableSection
        title="Balances"
        empty="No leave types yet"
        columns={balanceColumns}
        rows={balances}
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
      />
      <TableSection
        title="History"
        empty="Nothing yet"
        columns={historyColumns}
        rows={history}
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
      />
    </>
  )
}
