import { useQuery } from "@tanstack/react-query"
import { CheckCheckIcon, SettingsIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import {
  NewDot,
  NewsPicture,
  NewsRow,
  newsStatus,
  NewsWords,
} from "@/components/news-row"
import { PageHeader } from "@/components/page-header"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { Button, buttonVariants } from "@/components/ui/button"
import { useFilters } from "@/hooks/use-filters"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { formatAgo } from "@/lib/format"
import { newsAreaLabels } from "@/lib/labels"
import { allNewsQuery, useReadNews } from "@/lib/news-api"
import { cn } from "@/lib/utils"
import {
  daysOfNews,
  newsAreas,
  newsKinds,
  type News,
} from "../../shared/notifications"

const columns: Column<News>[] = [
  {
    title: "What happened",
    isLink: true,
    cell: (news) => (
      <span className="flex items-center gap-3">
        <NewDot isNew={news.isNew} />
        <NewsPicture news={news} />
        <NewsWords news={news} />
      </span>
    ),
  },
  { title: "About", isLong: true, cell: ({ detail }) => detail },
  {
    title: "Kind",
    from: "large",
    cell: ({ kind }) => newsAreaLabels[newsKinds[kind].area],
  },
  {
    title: "Status",
    from: "medium",
    cell: ({ status }) =>
      status && <StatusBadge status={newsStatus(status)} />,
  },
  { title: "When", cell: ({ at }) => formatAgo(at) },
]

const reads = [
  { value: "new", label: "New" },
  { value: "read", label: "Read" },
]
const rules = {
  search: text("search"),
  areas: choices("kind", { known: newsAreas }),
  reads: choices("read", { known: reads.map(({ value }) => value) }),
}
const readOf = ({ isNew }: News) => (isNew ? "new" : "read")

/** Everything that was under the bell, until it is 60 days old. */
export function NotificationsPage() {
  const { data, error, refetch } = useQuery(allNewsQuery)
  const { mutate: read } = useReadNews()
  const { path: pathToSettings } = usePageDrawer("notifications")
  const { filters, change, reset, isFiltered } = useFilters(rules)

  const found = ({ search, areas, reads }: typeof filters) =>
    (data?.news ?? []).filter(
      (news) =>
        hasWords(search, news.by?.name, news.text, news.detail) &&
        allows(areas, newsKinds[news.kind].area) &&
        allows(reads, readOf(news))
    )
  const shown = found(filters)
  const inAnyArea = found({ ...filters, areas: [] })
  const readOrNot = found({ ...filters, reads: [] })
  const isHiding = isFiltered || filters.search !== ""

  return (
    <>
      <PageHeader
        page="Notifications"
        about={
          !error && (
            <ListCount
              count={data && shown.length}
              one="notification"
              many="notifications"
              note={`Kept for ${daysOfNews} days`}
            />
          )
        }
        actions={
          <>
            <Link
              to={pathToSettings}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <SettingsIcon />
              Settings
            </Link>
            {(data?.unread ?? 0) > 0 && (
              <Button onClick={() => read({ all: true })}>
                <CheckCheckIcon />
                Mark all as read
              </Button>
            )}
          </>
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <TableBar
            search={{
              label: "Search notifications",
              placeholder: "Name or words",
              value: filters.search,
              onChange: (search) => change({ search }),
            }}
            isFiltered={isFiltered}
            onReset={reset}
          >
            <FacetedFilter
              title="Kind"
              options={newsAreas.map((area) => ({
                value: area,
                label: newsAreaLabels[area],
                count: inAnyArea.filter(
                  ({ kind }) => newsKinds[kind].area === area
                ).length,
              }))}
              selected={filters.areas}
              onChange={(areas) => change({ areas })}
            />
            <FacetedFilter
              title="Read"
              options={reads.map(({ value, label }) => ({
                value,
                label,
                count: readOrNot.filter((news) => readOf(news) === value)
                  .length,
              }))}
              selected={filters.reads}
              onChange={(reads) => change({ reads })}
            />
          </TableBar>
          <DataTable
            label="Notifications"
            columns={columns}
            rows={data && shown}
            keyOf={({ id }) => String(id)}
            linkTo={({ path }) => path}
            card={(news) => (
              <NewsRow news={news} className="rounded-lg border px-3" />
            )}
            empty={
              isHiding
                ? {
                    title: "Nothing matches",
                    help: "Try fewer words or reset the filters.",
                    action: <ResetFilters onReset={reset} />,
                  }
                : {
                    title: "Nothing yet",
                    help: "What others do that concerns you will be here.",
                  }
            }
          />
        </>
      )}
    </>
  )
}
