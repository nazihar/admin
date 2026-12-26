import { useState } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { SettingsHeader } from "@/components/settings-header"
import { DataTable, type Column } from "@/components/data-table"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { activityKindLabels, describeActivity } from "@/lib/activity-words"
import {
  activityPeopleQuery,
  activityQuery,
  type ActivityFilters,
} from "@/lib/api"
import { formatMoment } from "@/lib/format"
import { activityKinds, type ActivityEntry } from "../../shared/activity"

const noFilters: ActivityFilters = { kinds: [], people: [], from: "", to: "" }

const isAboutSomeoneElse = ({ actor, employee }: ActivityEntry) =>
  employee !== null && employee.code !== actor?.code

const columns: Column<ActivityEntry>[] = [
  {
    title: "When",
    isShort: true,
    cell: ({ at }) => <time dateTime={at}>{formatMoment(at)}</time>,
  },
  {
    title: "Who",
    isShort: true,
    cell: ({ actor }) => (actor ? <PersonName {...actor} /> : "The system"),
  },
  { title: "What", isLong: true, cell: describeActivity },
  {
    title: "About",
    isShort: true,
    cell: (entry) =>
      entry.employee &&
      isAboutSomeoneElse(entry) && (
        <Link
          to={`/employees/${entry.employee.code}`}
          className="hover:underline"
        >
          <PersonName
            name={entry.employee.fullName}
            code={entry.employee.code}
          />
        </Link>
      ),
  },
]

export function ActivityPage() {
  const [filters, setFilters] = useState(noFilters)
  const change = (changes: Partial<ActivityFilters>) =>
    setFilters({ ...filters, ...changes })
  const { data: people = [] } = useQuery(activityPeopleQuery)
  const isFiltered = Object.values(filters).some(({ length }) => length > 0)
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetching } =
    useInfiniteQuery(activityQuery(filters))
  const entries = data?.pages.flatMap((page) => page.entries)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader page="Activity" />
      <div className="flex flex-wrap items-center gap-2">
        <FacetedFilter
          title="Kind"
          options={activityKinds.map((kind) => ({
            value: kind,
            label: activityKindLabels[kind],
          }))}
          selected={filters.kinds}
          onChange={(kinds) => change({ kinds })}
        />
        <FacetedFilter
          title="Person"
          options={people.map(({ code, fullName }) => ({
            value: code,
            label: `${fullName}, ${code}`,
          }))}
          selected={filters.people}
          onChange={(people) => change({ people })}
        />
        {(["from", "to"] as const).map((end) => (
          <label key={end} className="flex items-center gap-2 text-sm">
            <span className="w-9 sm:w-auto">
              {end === "from" ? "From" : "To"}
            </span>
            <Input
              type="date"
              className="w-36"
              min={end === "to" ? filters.from : undefined}
              value={filters[end]}
              onChange={(event) => change({ [end]: event.target.value })}
            />
          </label>
        ))}
        {isFiltered && (
          <Button variant="ghost" onClick={() => setFilters(noFilters)}>
            Reset
            <XIcon />
          </Button>
        )}
      </div>

      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <>
          <DataTable
            label="Activity"
            columns={columns}
            rows={entries}
            keyOf={({ id }) => String(id)}
            linkTo={() => null}
            card={(entry) => <Entry entry={entry} />}
            empty={
              isFiltered
                ? {
                    title: "Nothing matches",
                    help: "Nothing recorded matches these filters.",
                    action: (
                      <ResetFilters onReset={() => setFilters(noFilters)} />
                    ),
                  }
                : { title: "Nothing recorded here yet" }
            }
          />
          {hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              disabled={isFetching}
              onClick={() => void fetchNextPage()}
            >
              Show older
            </Button>
          )}
        </>
      )}
    </div>
  )
}

function Entry({ entry }: { entry: ActivityEntry }) {
  const { actor, employee, at } = entry

  return (
    <div
      role="listitem"
      className="flex flex-col gap-1 rounded-lg border px-3 py-2.5 text-sm"
    >
      <div className="flex flex-wrap items-center gap-x-2">
        {actor ? <PersonName {...actor} /> : "The system"}
        <time dateTime={at} className="text-xs text-muted-foreground">
          {formatMoment(at)}
        </time>
      </div>
      <p className="break-words">{describeActivity(entry)}</p>
      {employee && isAboutSomeoneElse(entry) && (
        <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
          For
          <Link
            to={`/employees/${employee.code}`}
            className="text-foreground hover:underline"
          >
            <PersonName name={employee.fullName} code={employee.code} />
          </Link>
        </p>
      )}
    </div>
  )
}
