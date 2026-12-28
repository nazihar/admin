import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react"
import {
  CheckIcon,
  EllipsisIcon,
  LockIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { LinkedText } from "@/components/linked-text"
import { PersonName } from "@/components/person"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { focusInPlace } from "@/lib/focus"
import { formatAgo, formatMoment } from "@/lib/format"
import { isSending, useChangeMark } from "@/lib/memo-api"
import { markNames } from "@/lib/memo-review"
import { memoProblem } from "@/lib/memo-words"
import { sendOnEnter } from "@/lib/send-on-enter"
import { showInList } from "@/lib/show-in-list"
import { badgeTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  longestMemoComment,
  type MemoDetails,
  type MemoMark,
} from "../../shared/memos"

/** The colors of a mark's number, on the page and in the panel. */
export const numberTone = ({ isShared, resolved }: MemoMark) =>
  resolved ? "bg-neutral-500" : isShared ? "bg-amber-700" : "bg-sky-700"

/** A chosen card has the color of its mark on the page. */
const chosenTone = ({ isShared, resolved }: MemoMark) =>
  resolved
    ? "border-neutral-500 bg-neutral-500/10 ring-2 ring-neutral-500/30 hover:bg-neutral-500/10"
    : isShared
      ? "border-amber-700 bg-amber-400/15 ring-2 ring-amber-700/30 hover:bg-amber-400/15"
      : "border-sky-700 bg-sky-400/15 ring-2 ring-sky-700/30 hover:bg-sky-400/15"

/** As it stands on the page. */
export const MarkNumber = ({ mark }: { mark: MemoMark }) => (
  <span
    aria-hidden="true"
    className={cn(
      "mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[0.625rem] leading-none font-medium text-white tabular-nums",
      numberTone(mark)
    )}
  >
    {mark.number ?? <LockIcon className="size-2.5" />}
  </span>
)

/** One mark, what people wrote about it, and how to answer. */
export function ReviewEntry({
  mark,
  memo,
  withVersion,
  isChosen,
  turn = 0,
  isPlain = false,
  onGoTo,
  onDone,
}: {
  mark: MemoMark
  memo: MemoDetails
  withVersion: boolean
  isChosen: boolean
  /** Goes up each time someone chooses it. */
  turn?: number
  /** Without a frame of its own, where it stands alone. */
  isPlain?: boolean
  onGoTo: () => void
  onDone?: () => void
}) {
  const entry = useRef<HTMLDivElement>(null)
  const change = useChangeMark(memo.id, mark.id)
  const { mutate, mutateAsync, isPending } = change
  const [asks, setAsks] = useState<"share" | "delete" | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const { number, shape, version, page, by, at, text, resolved } = mark
  const kind = markNames[shape.kind]
  const name = number === null ? `your own ${kind.toLowerCase()}` : `${number}`
  const problem = memoProblem(change.error)
  const canAnswer = memo.canMark && mark.isShared && !isSending(mark)

  /** The whole card shows its place, but what is inside keeps its own job. */
  function handleClick({ target, currentTarget }: MouseEvent<HTMLElement>) {
    const isInside = target instanceof Element && currentTarget.contains(target)
    if (!isInside || target.closest("button, a, form")) return
    // Someone who selects the words wants to copy them.
    if (window.getSelection()?.isCollapsed === false) return
    onGoTo()
  }

  // Chosen on the page, it comes into view here.
  useEffect(() => {
    if (isChosen && !isPlain && entry.current) showInList(entry.current)
  }, [isChosen, turn, isPlain])

  return (
    <div
      ref={entry}
      role="group"
      aria-label={number === null ? "Your own mark" : `Comment ${number}`}
      aria-current={isChosen || undefined}
      className={cn(
        "flex min-w-0 scroll-my-2 flex-col gap-2 text-sm",
        !isPlain && "cursor-pointer rounded-lg border p-3 hover:bg-muted/50",
        !isPlain && isChosen && chosenTone(mark)
      )}
      onClick={isPlain ? undefined : handleClick}
    >
      <div className="flex items-start gap-2">
        <MarkNumber mark={mark} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <PersonName {...by} />
          <button
            type="button"
            title={formatMoment(at)}
            className="self-start text-left text-xs text-muted-foreground underline-offset-4 hover:underline"
            onClick={onGoTo}
          >
            {[
              formatAgo(at),
              shape.kind !== "comment" && !text && kind.toLowerCase(),
              withVersion && `version ${version}`,
              `page ${page}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </button>
        </div>
        {!mark.isShared && (
          <Badge className={badgeTones.blue}>
            <LockIcon />
            Only me
          </Badge>
        )}
        {canAnswer && (
          <Button
            variant="outline"
            size="sm"
            aria-label={
              resolved ? `Open ${name} again` : `Mark ${name} as done`
            }
            disabled={isPending}
            onClick={() =>
              mutate(
                { type: "resolve", isResolved: !resolved },
                { onSuccess: onDone }
              )
            }
          >
            {resolved ? <RotateCcwIcon /> : <CheckIcon />}
            {resolved ? "Open again" : "Done"}
          </Button>
        )}
        {mark.canChange && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Change ${name}`}
                />
              }
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {memo.canMark && (
                <>
                  <DropdownMenuItem onClick={() => setIsEditing(true)}>
                    <PencilIcon />
                    {text ? "Edit" : "Add a comment"}
                  </DropdownMenuItem>
                  {mark.isShared ? (
                    <DropdownMenuItem
                      onClick={() => mutate({ type: "unshare" })}
                    >
                      <LockIcon />
                      Only for me
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onClick={() => setAsks("share")}>
                      <UsersIcon />
                      Share
                    </DropdownMenuItem>
                  )}
                </>
              )}
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setAsks("delete")}
              >
                <Trash2Icon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {isEditing ? (
        <Writing
          label="Your comment"
          send="Save"
          start={text ?? ""}
          // A mark can also stand without words, but a comment can't.
          canBeEmpty={shape.kind !== "comment"}
          change={change}
          onSend={(next) => mutateAsync({ type: "text", text: next || null })}
          onClose={() => setIsEditing(false)}
        />
      ) : (
        text && <LinkedText text={text} />
      )}
      {mark.replies.length > 0 && (
        <ol
          aria-label={`Replies to ${name}`}
          className="flex flex-col gap-3 border-l pl-3"
        >
          {mark.replies.map((one) => (
            <li key={one.id} className="flex min-w-0 flex-col gap-1">
              <PersonName {...one.by} />
              <span
                className="text-xs text-muted-foreground"
                title={formatMoment(one.at)}
              >
                {formatAgo(one.at)}
              </span>
              <LinkedText text={one.text} />
            </li>
          ))}
        </ol>
      )}
      {resolved && (
        <span className="text-xs text-muted-foreground">
          Marked as done by {resolved.by.name}, {formatAgo(resolved.at)}
        </span>
      )}
      {canAnswer && !isEditing && (
        <Writing
          label={`Reply to ${name}`}
          send="Reply"
          isAlwaysThere
          change={change}
          onSend={(text) => mutateAsync({ type: "replies", text })}
        />
      )}
      {!asks && problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      <AskDialog
        isOpen={asks === "share"}
        close={() => setAsks(null)}
        title="Share this?"
        yes="Share"
        tone="blue"
        problem={problem}
        isPending={isPending}
        onYes={() =>
          mutate({ type: "share" }, { onSuccess: () => setAsks(null) })
        }
      >
        The writer of the memo and all approvers see it then. You can change
        that until someone answers.
      </AskDialog>
      <AskDialog
        isOpen={asks === "delete"}
        close={() => setAsks(null)}
        title="Delete this?"
        yes="Delete"
        problem={problem}
        isPending={isPending}
        onYes={() => mutate({ type: "delete" })}
      >
        {mark.isShared
          ? "Nobody sees it anymore, and it can't be brought back."
          : "Only you can see it, and it can't be brought back."}
      </AskDialog>
    </div>
  )
}

/**
 * A small form. The reply box is always there, and gets its buttons once
 * someone goes to it.
 */
function Writing({
  label,
  send,
  start = "",
  isAlwaysThere = false,
  canBeEmpty = false,
  change: { isPending, reset },
  onSend,
  onClose,
}: {
  label: string
  send: string
  start?: string
  isAlwaysThere?: boolean
  canBeEmpty?: boolean
  change: ReturnType<typeof useChangeMark>
  onSend: (text: string) => Promise<unknown>
  onClose?: () => void
}) {
  const [text, setText] = useState(start)
  const [isOpen, setIsOpen] = useState(!isAlwaysThere)
  const canSend =
    (canBeEmpty || text.trim() !== "") && (isAlwaysThere || !isPending)

  function close() {
    setText(start)
    setIsOpen(!isAlwaysThere)
    onClose?.()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSend) return
    const sent = onSend(text.trim())
    if (!isAlwaysThere) {
      sent.then(close, () => {})
      return
    }
    // A reply shows at once. If that was wrong, people get their words back.
    close()
    sent.catch(() => {
      setText((next) => next || text)
      setIsOpen(true)
    })
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <Textarea
        aria-label={label}
        placeholder={send}
        rows={1}
        className={cn(!isOpen && "min-h-8 resize-none py-1.5")}
        value={text}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          reset()
          setText(event.target.value)
          // After sending one with Enter, the next one starts right away.
          setIsOpen(true)
        }}
        onKeyDown={sendOnEnter}
        maxLength={longestMemoComment}
        ref={isAlwaysThere ? undefined : focusInPlace}
      />
      {isOpen && (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              reset()
              close()
            }}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!canSend}>
            {send}
          </Button>
        </div>
      )}
    </form>
  )
}
