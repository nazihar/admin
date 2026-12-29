import { useQuery } from "@tanstack/react-query"
import { PencilIcon, PlusIcon } from "lucide-react"
import { Link, useParams, useSearchParams } from "react-router"

import { HolidayButtons } from "@/components/holidays"
import { PageHeader } from "@/components/page-header"
import { LeaveTabs } from "@/components/leave-tabs"
import { RecordHeader } from "@/components/record-header"
import { buttonVariants } from "@/components/ui/button"
import { useIsPhone } from "@/hooks/use-is-phone"
import { employeeLeaveQuery, meQuery, useIsHr } from "@/lib/api"
import { cn } from "@/lib/utils"

/** The signed-in person's own leave. */
export function LeavePage() {
  const { data: me } = useQuery(meQuery)
  const isHr = useIsHr()
  const isPhone = useIsPhone()
  const [address] = useSearchParams()
  const isHolidays = address.get("tab") === "holidays"

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        page="My leave"
        actions={isPhone && isHr && isHolidays && <HolidayButtons />}
        mainOnPhone="plus"
        main={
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
            <Link
              to={`/employees/${code}/leave/correct`}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <PencilIcon />
              Correct a balance
            </Link>
          )
        }
        main={
          data?.canCorrect && (
            <Link
              to={`/employees/${code}/leave/new`}
              className={cn(buttonVariants())}
            >
              <PlusIcon />
              Enter leave
            </Link>
          )
        }
      />
      <LeaveTabs key={code} code={code} />
    </div>
  )
}
