import { useQuery } from "@tanstack/react-query"
import { PencilIcon, PlusIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import { PageHeader } from "@/components/page-header"
import { LeaveTabs } from "@/components/leave-tabs"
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
          me?.employee && (
            <Link to="/leave/new" className={cn(buttonVariants())}>
              <PlusIcon />
              Request leave
            </Link>
          )
        }
      />
      {me && <LeaveTabs code={me.employee?.code ?? null} isOwn />}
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
      <LeaveTabs key={code} code={code} />
    </div>
  )
}
