import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { Link, useSearchParams } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { ListCount } from "@/components/list-count"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { memosQuery } from "@/lib/memo-api"
import { filterMemos, noMemoFilters, peopleIn } from "@/lib/memo-filters"
import {
  memoDay,
  needsMe,
  numberWithVersion,
  pathToOpen,
} from "@/lib/memo-words"
import { badgeTones, memoStatus, statuses } from "@/lib/status"
import { memoStatuses, type MemoSummary } from "../../shared/memos"

const lists = {
  waiting: {
    label: "Waiting for me",
    has: needsMe,
    title: "Nothing waits for you",
    help: "Memos that need your signature, and your own that came back, appear here.",
  },
  mine: {
    label: "My memos",
    has: ({ isMine }: MemoSummary) => isMine,
    title: "No memos yet",
    help: "Write a memo in Word, and send it from one signature to the next.",
  },
  shared: {
    label: "Shared with me",
    has: ({ isMine }: MemoSummary) => !isMine,
    title: "Nothing shared with you",
    help: "Memos of others that you sign or get a copy of appear here.",
  },
}
type ListName = keyof typeof lists
const names = Object.keys(lists) as ListName[]

const columns: Column<MemoSummary>[] = [
  {
    title: "Memo",
    isLink: true,
    cell: (memo) => (
      <>
        <div>{memo.subject}</div>
        <div className="font-normal text-muted-foreground">
          {numberWithVersion(memo)}
        </div>
      </>
    ),
  },
  {
    title: "From",
    isShort: true,
    cell: ({ initiator }) => (
      <PersonName name={initiator.fullName} code={initiator.code} />
    ),
  },
  {
    title: "Signs next",
    isShort: true,
    from: "medium",
    cell: ({ waitsFor }) =>
      waitsFor && <PersonName name={waitsFor.fullName} code={waitsFor.code} />,
  },
  { title: "Last change", from: "large", cell: memoDay },
  {
    title: "Status",
    cell: ({ status }) => <StatusBadge status={memoStatus[status]} />,
  },
]

const newMemo = (size?: "sm") => (
  <Link to="/memos/new" className={buttonVariants({ size })}>
    <PlusIcon />
    New memo
  </Link>
)

/** Memos that someone wrote, signs or gets a copy of. */
export function MemosPage() {
  const [address, setAddress] = useSearchParams()
  const { data, error, refetch } = useQuery(memosQuery)
  const [filters, setFilters] = useState(noMemoFilters)
  const change = (changes: Partial<typeof filters>) =>
    setFilters({ ...filters, ...changes })
  const isFiltered = Object.values(filters).some(({ length }) => length > 0)
  const reset = () => setFilters(noMemoFilters)

  const inList = (name: ListName) => data?.filter(lists[name].has)
  const asked = names.find((name) => name === address.get("list"))
  // Without anything to do, people come for their own.
  const list =
    asked ?? (data && inList("waiting")?.length === 0 ? "mine" : "waiting")
  const memos = inList(list)
  const shown = memos && filterMemos(memos, filters)

  return (
    <>
      <PageHeader
        page="Memos"
        about={
          !error && (
            <ListCount
              count={inList("waiting")?.length}
              one="memo waits for you"
              many="memos wait for you"
            />
          )
        }
        actions={newMemo()}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <Tabs
          value={list}
          onValueChange={(name: string) =>
            setAddress({ list: name }, { replace: true })
          }
          className="gap-4"
        >
          <TabsList className="max-w-full">
            {names.map((name) => (
              <TabsTrigger key={name} value={name} className="max-sm:text-xs">
                {lists[name].label}
                {name === "waiting" && !!inList(name)?.length && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {inList(name)?.length}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={list} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <InputGroup className="w-full sm:w-64">
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  aria-label="Search memos"
                  placeholder="Number or subject"
                  value={filters.search}
                  onChange={(event) => change({ search: event.target.value })}
                />
              </InputGroup>
              <FacetedFilter
                title="Status"
                options={memoStatuses.map((status) => {
                  const { label, tone } = statuses[memoStatus[status]]
                  return {
                    value: status,
                    label,
                    badgeClassName: badgeTones[tone],
                    count: memos?.filter((one) => one.status === status).length,
                  }
                })}
                selected={filters.statuses}
                onChange={(statuses) => change({ statuses })}
              />
              <FacetedFilter
                title="Person"
                options={peopleIn(memos ?? []).map(({ code, fullName }) => ({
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
                    value={filters[end]}
                    onChange={(event) => change({ [end]: event.target.value })}
                  />
                </label>
              ))}
              {isFiltered && (
                <Button variant="ghost" onClick={reset}>
                  Reset
                  <XIcon />
                </Button>
              )}
            </div>
            <DataTable
              label={lists[list].label}
              columns={columns}
              rows={shown}
              keyOf={({ id }) => id}
              linkTo={pathToOpen}
              card={(memo) => (
                <RowCard
                  title={memo.subject}
                  description={
                    <>
                      {numberWithVersion(memo)}
                      <br />
                      {memo.isMine
                        ? memo.waitsFor && `Waits for ${memo.waitsFor.fullName}`
                        : `From ${memo.initiator.fullName}`}
                    </>
                  }
                  to={pathToOpen(memo)}
                  badge={<StatusBadge status={memoStatus[memo.status]} />}
                />
              )}
              empty={
                memos?.length === 0
                  ? {
                      title: lists[list].title,
                      help: lists[list].help,
                      action: list === "mine" && newMemo("sm"),
                    }
                  : {
                      title: "Nothing matches",
                      action: <ResetFilters onReset={reset} />,
                    }
              }
            />
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}
