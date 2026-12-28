import type { FormEvent, ReactNode } from "react"
import { HighlighterIcon, MessageCirclePlusIcon } from "lucide-react"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import type { MemoReview } from "@/hooks/use-memo-review"
import { focusInPlace } from "@/lib/focus"
import { boundsOf } from "@/lib/memo-review"
import { memoProblem } from "@/lib/memo-words"
import { sendOnEnter } from "@/lib/send-on-enter"
import { cn } from "@/lib/utils"
import {
  longestMemoComment,
  type MemoMarkKind,
  type MemoMarkShape,
} from "../../shared/memos"

const labels: Record<MemoMarkKind, string> = {
  highlight: "Your comment on the marked words",
  comment: "Your comment on this place",
  pen: "Your comment on the drawing (optional)",
}

/** Writes a comment, beside the page's words or at the bottom of a phone. */
export function MarkForm({
  review,
  onSaved,
}: {
  review: MemoReview
  onSaved: (id: string) => void
}) {
  const { draft, write, discard, save, saveError } = review
  if (!draft) return null
  const { kind } = draft.shape
  const isDrawing = kind === "pen"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    save(onSaved)
  }

  return (
    <Form
      aria-label="New comment"
      className="flex flex-col gap-3"
      onSubmit={handleSubmit}
    >
      <FormField
        id="mark-text"
        label={labels[kind]}
        problem={memoProblem(saveError)}
      >
        <Textarea
          id="mark-text"
          placeholder="Your question or comment"
          className="max-h-40"
          value={draft.text}
          onChange={(event) => write({ text: event.target.value })}
          onKeyDown={sendOnEnter}
          maxLength={longestMemoComment}
          required={!isDrawing}
          // Someone who draws may want to add another line first.
          ref={isDrawing ? undefined : focusInPlace}
        />
      </FormField>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="font-normal">
          <Checkbox
            checked={draft.isPrivate}
            onCheckedChange={(isPrivate) => write({ isPrivate })}
          />
          Only for me
        </Label>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={discard}>
            Cancel
          </Button>
          <Button type="submit">
            {isDrawing ? "Save drawing" : "Comment"}
          </Button>
        </div>
      </div>
    </Form>
  )
}

/** What to do with the words that someone selected. */
export function WordActions({ review }: { review: MemoReview }) {
  const { commentOnWords, highlightWords, isSaving, saveError } = review
  return (
    <>
      <div
        role="group"
        aria-label="The selected words"
        className="flex gap-1"
        // Otherwise the words would not be selected anymore.
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
      >
        <Button variant="outline" onClick={commentOnWords}>
          <MessageCirclePlusIcon />
          Comment
        </Button>
        <Button variant="outline" disabled={isSaving} onClick={highlightWords}>
          <HighlighterIcon />
          Highlight
        </Button>
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {memoProblem(saveError)}
        </p>
      )}
    </>
  )
}

/** On a computer, both are beside what they are about. */
export function WritingBeside({
  review,
  page,
  onSaved,
}: {
  review: MemoReview
  page: number
  onSaved: (id: string) => void
}) {
  const { words, draft, discard } = review
  if (draft?.page === page) {
    return (
      <Beside
        shape={draft.shape}
        className="w-80"
        // It stays while someone draws more lines, or has written something.
        close={() => {
          if (draft.shape.kind !== "pen" && !draft.text.trim()) discard()
        }}
      >
        <MarkForm review={review} onSaved={onSaved} />
      </Beside>
    )
  }
  if (!draft && words?.page === page) {
    return (
      <Beside
        shape={{ kind: "highlight", areas: words.areas }}
        className="w-auto gap-1 p-1"
        keepsFocus
      >
        <WordActions review={review} />
      </Beside>
    )
  }
  return null
}

function Beside({
  shape,
  className,
  close,
  keepsFocus = false,
  children,
}: {
  shape: MemoMarkShape
  className: string
  close?: () => void
  keepsFocus?: boolean
  children: ReactNode
}) {
  const { x, y, width, height } = boundsOf(shape)
  return (
    <Popover
      open
      onOpenChange={(isOpen, { reason }) => {
        if (!isOpen && ["outside-press", "escape-key"].includes(reason)) {
          close?.()
        }
      }}
    >
      {/* Nothing to press, only the place that the box belongs to. */}
      <PopoverTrigger
        nativeButton={false}
        tabIndex={-1}
        aria-hidden="true"
        render={<span />}
        className="pointer-events-none absolute"
        style={{
          left: `${x * 100}%`,
          top: `${y * 100}%`,
          width: `${width * 100}%`,
          height: `${height * 100}%`,
        }}
      />
      <PopoverContent
        align="start"
        sideOffset={shape.kind === "comment" ? 16 : 8}
        className={cn(className)}
        initialFocus={keepsFocus || shape.kind === "pen" ? false : undefined}
        finalFocus={false}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}
