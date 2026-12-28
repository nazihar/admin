import { EmptyState, ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { ReviewEntry } from "@/components/review-entry"
import { SideScroll } from "@/components/side-scroll"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MemoReview } from "@/hooks/use-memo-review"
import { showInList } from "@/lib/show-in-list"
import { badgeTones } from "@/lib/status"
import {
  filterMarks,
  keyOf,
  listOf,
  noMarkFilters,
  type MarkList,
} from "@/lib/memo-review"
import type { MemoMark } from "../../shared/memos"

/** Everything that people marked and wrote, in a section for each version. */
export function ReviewPanel({
  review,
  hint,
  isBeside = false,
  onGoTo,
}: {
  review: MemoReview
  /** How to add something. */
  hint: string
  /** Next to the page, where the comments scroll on their own. */
  isBeside?: boolean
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

  const versions = [...new Set(review.listed.map(({ version }) => version))]
  const people = new Map(marks.map(({ by }) => [keyOf(by), by.name]))
  const fitting = filterMarks(marks, filters)
  const count = (one: MarkList) =>
    fitting.filter((mark) => listOf(mark) === one).length
  const isFiltered = Object.values(filters).some((chosen) => chosen.length > 0)

  const comments = (
    <>
      {review.listed.length > 0 ? (
        versions.map((version) => (
          <VersionComments
            key={version}
            review={review}
            version={version}
            onGoTo={onGoTo}
          />
        ))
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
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
        {people.size > 1 && (
          <FacetedFilter
            title="Person"
            options={[...people].map(([value, label]) => ({ value, label }))}
            selected={filters.people}
            onChange={(people) => setFilters({ people })}
          />
        )}
        {isFiltered && (
          <Button variant="outline" onClick={() => setFilters(noMarkFilters)}>
            Reset
          </Button>
        )}
      </div>
      {isBeside ? <SideScroll>{comments}</SideScroll> : comments}
    </>
  )
}

const sectionId = (version: number) => `comments-${version}`

/** Brings the comments of a version into view, once someone opens it. */
export function showComments(version: number) {
  const section = document.getElementById(sectionId(version))
  if (section) showInList(section)
}

/** The comments on one version. The newest version comes first. */
function VersionComments({
  review,
  version,
  onGoTo,
}: {
  review: MemoReview
  version: number
  onGoTo: (mark: MemoMark) => void
}) {
  const { memo, version: shown, listed, chosen, turn } = review
  const marks = listed.filter((mark) => mark.version === version)
  const id = sectionId(version)
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="flex items-center gap-2 text-sm font-medium">
        Version {version}
        {memo.versions.length > 1 && version === shown.version && (
          <Badge className={badgeTones.blue}>On the page</Badge>
        )}
      </h2>
      <ol
        aria-label={`Comments on version ${version}`}
        className="flex flex-col gap-2"
      >
        {marks.map((mark) => (
          <li key={mark.id}>
            <ReviewEntry
              mark={mark}
              review={review}
              withVersion={false}
              isChosen={mark.id === chosen}
              turn={turn}
              onGoTo={() => onGoTo(mark)}
            />
          </li>
        ))}
      </ol>
    </section>
  )
}
