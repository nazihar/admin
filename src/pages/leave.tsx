import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { BalancesSkeleton, LeaveBalances } from "@/components/leave-balances"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { PersonName } from "@/components/person"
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
      <Breadcrumbs page="Leave" />
      {!me ? (
        <BalancesSkeleton />
      ) : me.employee ? (
        <>
          <div className="flex flex-wrap justify-end gap-2">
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
          </div>
          <LeaveBalances code={me.employee.code} />
        </>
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
      <RecordBreadcrumb code={code} page="Leave" />
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PersonName name={data.fullName} code={data.code} />
          {data.canCorrect && (
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/employees/${code}/leave/correct`}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                Correct a balance
              </Link>
              <Link
                to={`/employees/${code}/leave/new`}
                className={cn(buttonVariants({ size: "sm" }))}
              >
                Enter leave
              </Link>
            </div>
          )}
        </div>
      )}
      <LeaveBalances code={code} />
    </div>
  )
}
