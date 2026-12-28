import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"

import { EmptyState, ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { ReviewEntry } from "@/components/review-entry"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MemoReview } from "@/hooks/use-memo-review"
import {
  filterMarks,
  keyOf,
  listOf,
  markBeside,
  noMarkFilters,
  type MarkList,
} from "@/lib/memo-review"
import type { MemoMark } from "../../shared/memos"

/** Everything that people marked and wrote, from every version. */
export function ReviewPanel({
  review,
  hint,
  onGoTo,
}: {
  review: MemoReview
  /** How to add something. */
  hint: string
  /** Shows a mark on its page. */
  onGoTo: (mark: MemoMark) => void
}) {
  const { memo, marks, error, refetch, filters, setFilters, list } = review

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!marks) {
    return (
      <Loading>
        <ListSkeleton title="Comments" withAvatar />
      </Loading>
    )
  }
  if (marks.length === 0) {
    return (
      <EmptyState
        title="No comments yet"
        help={memo.canMark ? `${hint}.` : undefined}
      />
    )
  }

  const versions = [...new Set(marks.map(({ version }) => version))].sort(
    (one, other) => other - one
  )
  const people = new Map(marks.map(({ by }) => [keyOf(by), by.name]))
  const fitting = filterMarks(marks, filters)
  const count = (one: MarkList) =>
    fitting.filter((mark) => listOf(mark) === one).length
  const isFiltered = Object.values(filters).some((chosen) => chosen.length > 0)

  function step(by: 1 | -1) {
    const next = markBeside(review.listed, review.chosen, by)
    if (next) onGoTo(next)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label="Which comments"
          variant="outline"
          spacing={0}
          value={[list]}
          onValueChange={([next]) =>
            next && review.setList(next === "done" ? "done" : "open")
          }
        >
          <ToggleGroupItem value="open">Open {count("open")}</ToggleGroupItem>
          <ToggleGroupItem value="done">Done {count("done")}</ToggleGroupItem>
        </ToggleGroup>
        {review.listed.length > 0 && (
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous comment"
              onClick={() => step(-1)}
            >
              <ArrowUpIcon />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next comment"
              onClick={() => step(1)}
            >
              <ArrowDownIcon />
            </Button>
          </div>
        )}
      </div>
      {(people.size > 1 || versions.length > 1) && (
        <div className="flex flex-wrap items-center gap-2">
          {people.size > 1 && (
            <FacetedFilter
              title="Person"
              options={[...people].map(([value, label]) => ({ value, label }))}
              selected={filters.people}
              onChange={(people) => setFilters({ ...filters, people })}
            />
          )}
          {versions.length > 1 && (
            <FacetedFilter
              title="Version"
              options={versions.map((version) => ({
                value: String(version),
                label: `Version ${version}`,
              }))}
              selected={filters.versions}
              onChange={(versions) => setFilters({ ...filters, versions })}
            />
          )}
          {isFiltered && (
            <Button variant="outline" onClick={() => setFilters(noMarkFilters)}>
              Reset
            </Button>
          )}
        </div>
      )}
      {review.listed.length > 0 ? (
        <ol aria-label="Comments" className="flex flex-col gap-2">
          {review.listed.map((mark) => (
            <li key={mark.id}>
              <ReviewEntry
                mark={mark}
                memo={memo}
                withVersion={versions.length > 1 || memo.version > 1}
                isChosen={mark.id === review.chosen}
                onGoTo={() => onGoTo(mark)}
              />
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState
          title={
            isFiltered
              ? "Nothing fits these filters"
              : list === "open"
                ? "No open comments"
                : "Nothing is done yet"
          }
          action={
            isFiltered && (
              <ResetFilters onReset={() => setFilters(noMarkFilters)} />
            )
          }
        />
      )}
      {memo.canMark && list === "open" && review.listed.length > 0 && (
        <p className="rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </>
  )
}
