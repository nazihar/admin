import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"

import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { LoadProblem } from "@/components/load-problem"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { employeeLeaveQuery } from "@/lib/api"
import { formatDate, formatDays, formatLeave } from "@/lib/format"
import { leaveEntryLabels } from "@/lib/labels"
import type { LeaveBalance, LeaveEntry } from "../../shared/leave"

/** What a person has left of each leave type, and how it came about. */
export function LeaveBalances({ code }: { code: string }) {
  const { data, error, refetch } = useQuery(employeeLeaveQuery(code))

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!data) return <BalancesSkeleton />
  return (
    <CardColumns>
      {data.balances.map((balance) => (
        <BalanceCard key={balance.type.id} {...balance} />
      ))}
    </CardColumns>
  )
}

export function BalancesSkeleton() {
  return (
    <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <DetailsSkeleton key={index} />
      ))}
    </Loading>
  )
}

function BalanceCard({ type, left, waiting, entries }: LeaveBalance) {
  return (
    <Card role="group" aria-label={type.name}>
      <CardHeader className="border-b">
        <CardTitle>{type.name}</CardTitle>
        <CardDescription>
          {left === null
            ? "HR decides the number of days"
            : type.grant === "earned"
              ? "Unused days carry over"
              : "For this calendar year"}
          {waiting > 0 && `, ${formatDays(waiting)} waiting for an answer`}
        </CardDescription>
        {left !== null && (
          <CardAction className="font-medium">
            {formatDays(left)} left
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-3 text-sm">
            {entries.map((entry) => (
              <Entry key={entry.id} {...entry} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function Entry({ kind, days, note, date, leave }: LeaveEntry) {
  return (
    <li className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p>
          {leave ? (
            <Link
              to={`/requests/${leave.requestId}`}
              className="underline underline-offset-4"
            >
              {leaveEntryLabels[kind]}
            </Link>
          ) : (
            leaveEntryLabels[kind]
          )}
        </p>
        <p className="text-xs break-words text-muted-foreground">
          {[
            leave ? formatLeave({ ...leave, halfDay: null }) : formatDate(date),
            note,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
      </div>
      <span className="shrink-0 tabular-nums">
        {days > 0 ? `+${days}` : days}
      </span>
    </li>
  )
}
