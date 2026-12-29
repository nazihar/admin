import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon, SearchIcon } from "lucide-react"

import { RowList } from "@/components/row-list"
import { EmptyState } from "@/components/empty-state"
import { LoadProblem } from "@/components/load-problem"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { memosQuery, memoTemplatesQuery } from "@/lib/memo-api"
import { canUseAgain, memoDay } from "@/lib/memo-words"
import { memoStatus } from "@/lib/status"

type ChooseProps = {
  onChoose: (id: string) => void
  /** After a choice, until the new memo is there. */
  isPending: boolean
  problem: string | null
  /** Beside the search, such as the way back. */
  before?: ReactNode
}

/** What people can start a new memo from. */
export function ChooseTemplate(props: ChooseProps) {
  const { data, error, refetch } = useQuery(memoTemplatesQuery)
  return (
    <ChooseOne
      {...props}
      label="Search templates"
      error={error}
      retry={refetch}
      rows={data?.all.map(({ id, subject, approvers }) => ({
        id,
        title: subject,
        about: `Approvers: ${approvers.map((one) => one.fullName).join(", ")}`,
        end: <ChevronRightIcon className="size-4" />,
      }))}
      empty={{
        title: "No templates yet",
        help: "An admin can add them in the settings. Until then, start from a previous memo or a blank one.",
      }}
    />
  )
}

/** Someone's own memos that were published, the newest first. */
export function ChooseMemo(props: ChooseProps) {
  const { data, error, refetch } = useQuery(memosQuery)
  return (
    <ChooseOne
      {...props}
      label="Search your memos"
      error={error}
      retry={refetch}
      rows={data?.filter(canUseAgain).map((memo) => ({
        id: memo.id,
        title: memo.subject,
        about: `${memo.number} · ${memoDay(memo)}`,
        end: <StatusBadge status={memoStatus[memo.status]} />,
      }))}
      empty={{
        title: "No memos yet",
        help: "Memos that you wrote and published appear here.",
      }}
    />
  )
}

function ChooseOne({
  label,
  rows,
  error,
  retry,
  empty,
  onChoose,
  isPending,
  problem,
  before,
}: ChooseProps & {
  label: string
  rows:
    { id: string; title: string; about: string; end: ReactNode }[] | undefined
  error: Error | null
  retry: () => Promise<unknown>
  empty: { title: string; help: string }
}) {
  const [search, setSearch] = useState("")
  const words = search.trim().toLowerCase()
  const shown = rows?.filter(({ title, about }) =>
    `${title} ${about}`.toLowerCase().includes(words)
  )

  return (
    <>
      <div className="flex items-center gap-2">
        {before}
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label={label}
            placeholder={label}
            value={search}
            // Nothing is lost when someone closes it after a search.
            onChange={(event) => {
              event.stopPropagation()
              setSearch(event.target.value)
            }}
          />
        </InputGroup>
      </div>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
      {error ? (
        <LoadProblem error={error} retry={retry} />
      ) : !shown ? (
        <Loading>
          <ListSkeleton />
        </Loading>
      ) : shown.length === 0 ? (
        <EmptyState
          {...(rows?.length ? { title: "Nothing matches" } : empty)}
        />
      ) : (
        <RowList>
          {shown.map(({ id, title, about, end }) => (
            <div role="listitem" key={id}>
              <Item
                variant="outline"
                size="sm"
                className="cursor-pointer text-left hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
                render={
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onChoose(id)}
                  />
                }
              >
                <ItemContent className="min-w-0">
                  <ItemTitle className="break-words">{title}</ItemTitle>
                  <ItemDescription>{about}</ItemDescription>
                </ItemContent>
                <ItemActions>{end}</ItemActions>
              </Item>
            </div>
          ))}
        </RowList>
      )}
    </>
  )
}
