import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { NoticeItem, noticeStatus } from "@/components/notice-item"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { noticesQuery, useIsHr } from "@/lib/api"
import { formatDate, formatDay } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { NoticeSummary } from "../../shared/notices"

const columns: Column<NoticeSummary>[] = [
  { title: "Notice", isLink: true, isLong: true, cell: ({ title }) => title },
  {
    title: "Written on",
    from: "medium",
    cell: ({ writtenAt }) => formatDay(writtenAt),
  },
  {
    title: "Shown until",
    cell: ({ shownUntil }) => formatDate(shownUntil),
  },
  {
    title: "Status",
    cell: (notice) => <StatusBadge status={noticeStatus(notice)} />,
  },
]

/** Every notice, also the older ones. HR writes new ones here. */
export function NoticesPage() {
  const { data: notices, error, refetch } = useQuery(noticesQuery)
  const isHr = useIsHr()

  return (
    <>
      <PageHeader
        parents={[{ to: "/", label: "Home" }]}
        page="Notices"
        about={
          !error && (
            <ListCount count={notices?.length} one="notice" many="notices" />
          )
        }
        actions={
          isHr && (
            <Link to="/notices/new" className={cn(buttonVariants())}>
              <PlusIcon />
              New notice
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Notices"
          columns={columns}
          rows={notices}
          keyOf={({ id }) => id}
          linkTo={({ id }) => `/notices/${id}`}
          card={(notice) => <NoticeItem notice={notice} withStatus />}
          empty={{
            title: "No notices yet",
            help: isHr
              ? "Tell everyone something, such as the office hours during Eid."
              : "What HR writes for everyone will be here.",
            action: isHr && (
              <Link
                to="/notices/new"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                New notice
              </Link>
            ),
          }}
        />
      )}
    </>
  )
}
