import { useEffect, useRef, useState, type FormEvent } from "react"
import { LockIcon } from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { CheckField } from "@/components/check-field"
import { EmptyState, ResetFilters } from "@/components/empty-state"
import { FacetedFilter } from "@/components/faceted-filter"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { MemoReview } from "@/hooks/use-memo-review"
import { formatMoment } from "@/lib/format"
import { useChangeMark } from "@/lib/memo-api"
import {
  filterMarks,
  keyOf,
  markNames,
  markStates,
  noMarkFilters,
  stateOf,
} from "@/lib/memo-review"
import { memoProblem } from "@/lib/memo-words"
import { badgeTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import { longestMemoComment, type MemoMark } from "../../shared/memos"

/** Everything that people marked and wrote, from every version. */
export function ReviewPanel({
  review,
  onGoTo,
  onSaved,
}: {
  review: MemoReview
  /** Shows a mark on its page. */
  onGoTo: (mark: MemoMark) => void
  onSaved: () => void
}) {
  const { memo, marks, error, refetch, filters, setFilters, draft } = review

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!marks) {
    return (
      <Loading>
        <ListSkeleton title="Review" withAvatar />
      </Loading>
    )
  }
  const versions = [...new Set(marks.map(({ version }) => version))].sort(
    (one, other) => other - one
  )
  const people = new Map(marks.map(({ by }) => [keyOf(by), by.name]))
  const shown = filterMarks(marks, filters)
  const isFiltered = Object.values(filters).some((chosen) => chosen.length > 0)

  return (
    <>
      {draft && <NewMark review={review} onSaved={onSaved} />}
      {marks.length === 0 ? (
        !draft && (
          <EmptyState
            title="Nothing marked yet"
            help={
              memo.canMark
                ? "Highlight, comment or draw on the page. It shows here."
                : undefined
            }
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <FacetedFilter
              title="Status"
              options={Object.entries(markStates).map(([value, label]) => ({
                value,
                label,
                count: marks.filter((mark) => stateOf(mark) === value).length,
              }))}
              selected={filters.states}
              onChange={(states) => setFilters({ ...filters, states })}
            />
            {people.size > 1 && (
              <FacetedFilter
                title="Person"
                options={[...people].map(([value, label]) => ({
                  value,
                  label,
                }))}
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
              <Button variant="ghost" onClick={() => setFilters(noMarkFilters)}>
                Reset
              </Button>
            )}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title="Nothing fits these filters"
              action={
                <ResetFilters onReset={() => setFilters(noMarkFilters)} />
              }
            />
          ) : (
            <ol aria-label="Review" className="flex flex-col gap-2">
              {shown.map((mark) => (
                <Entry
                  key={mark.id}
                  mark={mark}
                  review={review}
                  onGoTo={() => onGoTo(mark)}
                />
              ))}
            </ol>
          )}
        </>
      )}
    </>
  )
}

function NewMark({
  review,
  onSaved,
}: {
  review: MemoReview
  onSaved: () => void
}) {
  const { draft, write, discard, save, isSaving, saveError } = review
  if (!draft) return null
  const { kind } = draft.shape
  const isNeeded = kind === "comment"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save(onSaved)
  }

  return (
    <Form
      aria-label="New mark"
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={handleSubmit}
    >
      <FormField
        id="mark-text"
        label={isNeeded ? "Comment" : "Comment (optional)"}
        problem={memoProblem(saveError)}
      >
        <Textarea
          id="mark-text"
          placeholder="Such as: which month is this for?"
          value={draft.text}
          onChange={(event) => write({ text: event.target.value })}
          maxLength={longestMemoComment}
          required={isNeeded}
          autoFocus={isNeeded}
        />
      </FormField>
      <CheckField
        id="mark-private"
        label="Only for me"
        help="Nobody else sees it. You can share it later."
        checked={draft.isPrivate}
        onChange={(isPrivate) => write({ isPrivate })}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={discard}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          Add {markNames[kind].toLowerCase()}
        </Button>
      </div>
    </Form>
  )
}

function Entry({
  mark,
  review: { memo, chosen },
  onGoTo,
}: {
  mark: MemoMark
  review: MemoReview
  onGoTo: () => void
}) {
  const entry = useRef<HTMLLIElement>(null)
  const isChosen = mark.id === chosen
  const { mutate, error, isPending } = useChangeMark(memo.id, mark.id)
  const [asks, setAsks] = useState<"share" | "delete" | null>(null)
  const [reply, setReply] = useState<string | null>(null)
  const { number, shape, version, page, by, at, text, resolved } = mark
  const name = number === null ? "mark" : `mark ${number}`

  // Chosen on the page, it comes into view here.
  useEffect(() => {
    if (isChosen) entry.current?.scrollIntoView({ block: "nearest" })
  }, [isChosen])

  function handleReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate(
      { type: "replies", text: reply ?? "" },
      { onSuccess: () => setReply(null) }
    )
  }

  return (
    <li
      ref={entry}
      aria-current={isChosen || undefined}
      className={cn(
        "flex min-w-0 scroll-my-2 flex-col gap-2 rounded-lg border p-3 text-sm",
        isChosen && "border-blue-600 dark:border-blue-400"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <PersonName {...by} />
        {!mark.isShared ? (
          <Badge className={badgeTones.blue}>
            <LockIcon />
            {markStates.private}
          </Badge>
        ) : (
          <Badge className={badgeTones[resolved ? "green" : "amber"]}>
            {resolved ? markStates.resolved : markStates.open}
          </Badge>
        )}
      </div>
      <button
        type="button"
        className="self-start text-left text-xs text-muted-foreground underline-offset-4 hover:underline"
        onClick={onGoTo}
      >
        {[
          [markNames[shape.kind], number].filter(Boolean).join(" "),
          memo.version > 1 && `version ${version}`,
          `page ${page}`,
          formatMoment(at),
        ]
          .filter(Boolean)
          .join(", ")}
      </button>
      {text && <LinkedText text={text} />}
      {mark.replies.length > 0 && (
        <ol
          aria-label={`Replies to ${name}`}
          className="flex flex-col gap-3 border-l pl-3"
        >
          {mark.replies.map((one) => (
            <li key={one.id} className="flex min-w-0 flex-col gap-1">
              <PersonName {...one.by} />
              <span className="text-xs text-muted-foreground">
                {formatMoment(one.at)}
              </span>
              <LinkedText text={one.text} />
            </li>
          ))}
        </ol>
      )}
      {resolved && (
        <span className="text-xs text-muted-foreground">
          Resolved by {resolved.by.name}, {formatMoment(resolved.at)}
        </span>
      )}
      {reply !== null && memo.canMark ? (
        <Form className="flex flex-col gap-2" onSubmit={handleReply}>
          <FormField
            id={`reply-${mark.id}`}
            label="Reply"
            problem={memoProblem(error)}
          >
            <Textarea
              id={`reply-${mark.id}`}
              placeholder="Write a reply"
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              maxLength={longestMemoComment}
              required
              autoFocus
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReply(null)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isPending}>
              Send
            </Button>
          </div>
        </Form>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 empty:hidden">
            {memo.canMark && mark.isShared && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Reply to ${name}`}
                  onClick={() => setReply("")}
                >
                  Reply
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`${resolved ? "Reopen" : "Resolve"} ${name}`}
                  disabled={isPending}
                  onClick={() =>
                    mutate({ type: "resolve", isResolved: !resolved })
                  }
                >
                  {resolved ? "Reopen" : "Resolve"}
                </Button>
              </>
            )}
            {memo.canMark && !mark.isShared && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAsks("share")}
              >
                Share
              </Button>
            )}
            {!mark.isShared && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAsks("delete")}
              >
                Delete
              </Button>
            )}
          </div>
          {!asks && error && (
            <p role="alert" className="text-destructive">
              {memoProblem(error)}
            </p>
          )}
        </>
      )}
      <AskDialog
        isOpen={asks === "share"}
        close={() => setAsks(null)}
        title="Share this mark?"
        yes="Share"
        tone="blue"
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() =>
          mutate({ type: "share" }, { onSuccess: () => setAsks(null) })
        }
      >
        The writer of the memo and all approvers see it then. It can't be
        deleted or made private again.
      </AskDialog>
      <AskDialog
        isOpen={asks === "delete"}
        close={() => setAsks(null)}
        title="Delete this mark?"
        yes="Delete"
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() => mutate({ type: "delete" })}
      >
        Only you can see it, and it can't be brought back.
      </AskDialog>
    </li>
  )
}
