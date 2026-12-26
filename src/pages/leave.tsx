import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { PageHeader } from "@/components/page-header"
import { BalancesSkeleton, LeaveBalances } from "@/components/leave-balances"
import { RecordHeader } from "@/components/record-header"
import { buttonVariants } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { employeeLeaveQuery, meQuery, useIsHr } from "@/lib/api"
import { cn } from "@/lib/utils"

/** The signed-in person's own leave. */
export function LeavePage() {
  const { data: me } = useQuery(meQuery)
  const isHr = useIsHr()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="Leave"
        actions={
          me?.employee && (
            <>
              {isHr && (
                <Link
                  to="/leave/balances"
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  Everyone's balances
                </Link>
              )}
              <Link
                to="/leave/calendar"
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Who is away
              </Link>
              <Link to="/leave/new" className={cn(buttonVariants())}>
                Request leave
              </Link>
            </>
          )
        }
      />
      {!me ? (
        <BalancesSkeleton />
      ) : me.employee ? (
        <LeaveBalances code={me.employee.code} />
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>
              This login has no employee record, so it has no leave.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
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
                Correct a balance
              </Link>
              <Link
                to={`/employees/${code}/leave/new`}
                className={cn(buttonVariants())}
              >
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
