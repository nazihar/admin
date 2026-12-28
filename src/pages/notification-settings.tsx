import { useQuery } from "@tanstack/react-query"
import { PencilIcon } from "lucide-react"
import { Link, useLocation } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useFilters } from "@/hooks/use-filters"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
import { formatCount } from "@/lib/format"
import { newsAreaLabels } from "@/lib/labels"
import { notificationSettingsQuery } from "@/lib/news-api"
import { badgeTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  emailWays,
  newsAreas,
  newsKind,
  newsKindNames,
  type EmailWay,
  type NewsKind,
  type NotificationSettings,
} from "../../shared/notifications"

const settingsPath = "/settings/notifications"
const cardButton = cn(buttonVariants({ variant: "outline", size: "sm" }))

export const wayStatus: Record<EmailWay, Status> = {
  at_once: "emailAtOnce",
  morning: "emailMorning",
  never: "emailNever",
}

export function NotificationSettingsPage() {
  const { data, error, refetch } = useQuery(notificationSettingsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Notifications" />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          {data ? (
            <Office settings={data} />
          ) : (
            <Loading>
              <DetailsSkeleton title="Whole company" rows={2} />
            </Loading>
          )}
          <Kinds settings={data} />
        </>
      )}
    </div>
  )
}

function Office({
  settings: { reminderDays, emailsNotices, today, refused },
}: {
  settings: NotificationSettings
}) {
  const details = [
    {
      label: "Emails today",
      value: `${today.sent} of ${today.most} sent${today.waiting > 0 ? `, ${today.waiting} waiting` : ""}`,
    },
    {
      label: "Reminder for whoever has to answer",
      value: `After ${formatCount(reminderDays, "working day", "working days")}`,
    },
    {
      label: "Important notices",
      value: emailsNotices
        ? "HR may send them by email"
        : "Not sent by email",
    },
  ]
  return (
    <Card role="group" aria-label="Whole company">
      <CardHeader className="border-b">
        <CardTitle>Whole company</CardTitle>
        <CardAction>
          <Link to={`${settingsPath}/company`} className={cardButton}>
            <PencilIcon />
            Change
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <dl className="grid gap-3 sm:grid-cols-3">
          {details.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {refused.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">
              Emails to these people don't arrive. Check their address under
              Users.
            </p>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {refused.map(({ name, code }) => (
                <li key={code ?? name}>
                  <PersonName name={name} code={code} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

type Row = { kind: NewsKind; way: EmailWay } & ReturnType<typeof newsKind>

const Way = ({ way }: { way: EmailWay }) => (
  <StatusBadge status={wayStatus[way]} />
)

function Change({ kind, isFixed, what }: Row) {
  const path = usePathTo()
  return isFixed ? (
    <Badge variant="outline">Always on</Badge>
  ) : (
    <Link
      to={path(kind)}
      className={cardButton}
      aria-label={`Change: ${what}`}
    >
      Change
    </Link>
  )
}

/** Keeps the filters of the list behind the drawer. */
function usePathTo() {
  const { search } = useLocation()
  return (kind: NewsKind) => `${settingsPath}/${kind}${search}`
}

const columns: Column<Row>[] = [
  { title: "What happens", isLink: true, isLong: true, cell: ({ what }) => what },
  { title: "Who is told", isLong: true, from: "medium", cell: ({ who }) => who },
  {
    title: "Kind",
    from: "large",
    cell: ({ area }) => newsAreaLabels[area],
  },
  {
    title: "Shown",
    from: "large",
    cell: ({ isOnHome, isOnlyEmail }) =>
      isOnlyEmail ? "Email only" : isOnHome ? "On Home" : "Under the bell",
  },
  { title: "Email", cell: ({ way }) => <Way way={way} /> },
  { title: "Actions", isActions: true, cell: (row) => <Change {...row} /> },
]

const rules = {
  search: text("search"),
  areas: choices("kind", { known: newsAreas }),
  ways: choices("email", { known: emailWays }),
}

function Kinds({ settings }: { settings: NotificationSettings | undefined }) {
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const path = usePathTo()
  const rows: Row[] = newsKindNames.map((kind) => ({
    kind,
    ...newsKind(kind),
    way: settings?.ways[kind] ?? newsKind(kind).email,
  }))
  const found = ({ search, areas, ways }: typeof filters) =>
    rows.filter(
      (row) =>
        hasWords(search, row.what, row.who) &&
        allows(areas, row.area) &&
        allows(ways, row.way)
    )
  const inAnyArea = found({ ...filters, areas: [] })
  const inAnyWay = found({ ...filters, ways: [] })

  return (
    <>
      <TableBar
        search={{
          label: "Search kinds of notifications",
          placeholder: "What happens, or who is told",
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
            count: inAnyArea.filter((row) => row.area === area).length,
          }))}
          selected={filters.areas}
          onChange={(areas) => change({ areas })}
        />
        <FacetedFilter
          title="Email"
          options={emailWays.map((way) => {
            const { label, tone } = statuses[wayStatus[way]]
            return {
              value: way,
              label,
              badgeClassName: badgeTones[tone],
              count: inAnyWay.filter((row) => row.way === way).length,
            }
          })}
          selected={filters.ways}
          onChange={(ways) => change({ ways })}
        />
      </TableBar>
      <DataTable
        label="Kinds of notifications"
        columns={columns}
        rows={settings && found(filters)}
        keyOf={({ kind }) => kind}
        linkTo={({ kind, isFixed }) => (isFixed ? null : path(kind))}
        card={({ kind, isFixed, what, who, way }) => (
          <RowCard
            to={isFixed ? null : path(kind)}
            title={what}
            description={isFixed ? `${who}. Always on` : who}
            badge={<Way way={way} />}
          />
        )}
        empty={{
          title: "Nothing matches",
          help: "Try fewer words or reset the filters.",
          action: <ResetFilters onReset={reset} />,
        }}
      />
    </>
  )
}
