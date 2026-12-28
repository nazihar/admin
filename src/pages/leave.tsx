import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, PencilIcon, PlusIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { BalancesSkeleton, LeaveBalances } from "@/components/leave-balances"
import { RecordHeader } from "@/components/record-header"
import { buttonVariants } from "@/components/ui/button"
import { employeeLeaveQuery, meQuery } from "@/lib/api"
import { cn } from "@/lib/utils"

/** The signed-in person's own leave. */
export function LeavePage() {
  const { data: me } = useQuery(meQuery)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="My leave"
        actions={
          <>
            <Link
              to="/leave/holidays"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <CalendarDaysIcon />
              Holidays
            </Link>
            {me?.employee && (
              <Link to="/leave/new" className={cn(buttonVariants())}>
                <PlusIcon />
                Request leave
              </Link>
            )}
          </>
        }
      />
      {!me ? (
        <BalancesSkeleton />
      ) : me.employee ? (
        <LeaveBalances code={me.employee.code} />
      ) : (
        <EmptyState
          title="No leave"
          help="This login has no employee record, so it has no leave."
        />
      )}
    </div>
  )
}

/** Someone's leave, for their manager and HR. */
export function EmployeeLeavePage() {
  const { code = "" } = useParams()
  const { data } = useQuery(employeeLeaveQuery(code))

  return (
    <div className="flex flex-col gap-4">
      <RecordHeader
        code={code}
        page="Leave"
        actions={
          data?.canCorrect && (
            <>
              <Link
                to={`/employees/${code}/leave/correct`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                <PencilIcon />
                Correct a balance
              </Link>
              <Link
                to={`/employees/${code}/leave/new`}
                className={cn(buttonVariants())}
              >
                <PlusIcon />
                Enter leave
              </Link>
            </>
          )
        }
      />
      <LeaveBalances code={code} />
    </div>
  )
}
