import { useState } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { activityKindLabels, describeActivity } from "@/lib/activity-words"
import {
  activityPeopleQuery,
  activityQuery,
  type ActivityFilters,
} from "@/lib/api"
import { formatMoment } from "@/lib/format"
import { activityKinds, type ActivityEntry } from "../../shared/activity"

const noFilters: ActivityFilters = { kinds: [], people: [], from: "", to: "" }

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
    <div className="flex max-w-3xl flex-col gap-3">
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
      ) : !entries ? (
        <Skeleton className="h-64" aria-label="Loading" />
      ) : (
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {entries.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {isFiltered
                  ? "Nothing recorded matches these filters."
                  : "Nothing recorded here yet."}
              </p>
            )}
            <ol className="flex flex-col gap-4">
              {entries.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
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
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function Entry({ entry }: { entry: ActivityEntry }) {
  const { actor, employee, at } = entry

  return (
    <li className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-2">
        {actor ? <PersonName {...actor} /> : "The system"}
        <time dateTime={at} className="text-xs text-muted-foreground">
          {formatMoment(at)}
        </time>
      </div>
      <p className="break-words">{describeActivity(entry)}</p>
      {employee && employee.code !== actor?.code && (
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
    </li>
  )
}
