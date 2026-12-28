import { useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { SendIcon } from "lucide-react"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { PersonName } from "@/components/person"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { employeesQuery } from "@/lib/api"
import { findNamed, mentionsIn, nameBeingTyped } from "@/lib/mentions"
import { sendOnEnter } from "@/lib/send-on-enter"
import { useChangeTask } from "@/lib/task-api"
import { taskProblem } from "@/lib/task-words"
import { cn } from "@/lib/utils"
import type { PersonLink } from "../../shared/employees"
import { longestComment } from "../../shared/tasks"

/** A comment on a task. After an "@", it offers the names of people. */
export function CommentForm({ id }: { id: string }) {
  const { mutateAsync, error } = useChangeTask(id)
  const { data: everyone } = useQuery(employeesQuery)
  const input = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState("")
  const [cursor, setCursor] = useState(0)
  const [chosen, setChosen] = useState<string[]>([])
  const [active, setActive] = useState(0)
  const [isListClosed, setIsListClosed] = useState(false)

  const people = (everyone ?? []).filter(({ status }) => status !== "left")
  // Without the names, nobody would hear that they were named.
  const isWaitingForNames = !everyone && message.includes("@")
  const typed = nameBeingTyped(message, cursor)
  const found =
    typed && !isListClosed ? findNamed(people, typed.search.trimEnd()) : []
  // Once the whole name is there, there is nothing left to choose.
  const offered = found.some(({ fullName }) =>
    typed?.search.startsWith(`${fullName} `)
  )
    ? []
    : found
  const current = Math.min(active, offered.length - 1)

  function choose({ code, fullName }: PersonLink) {
    if (!typed) return
    const before = `${message.slice(0, typed.start)}@${fullName} `
    setMessage(before + message.slice(cursor).trimStart())
    setCursor(before.length)
    setChosen([...chosen, code])
    setActive(0)
    input.current?.focus()
    // Only after the new text is in the field.
    requestAnimationFrame(() =>
      input.current?.setSelectionRange(before.length, before.length)
    )
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (offered.length === 0) return sendOnEnter(event)
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) {
      setActive((current + step + offered.length) % offered.length)
    } else if (event.key === "Enter" || event.key === "Tab") {
      choose(offered[current])
    } else if (event.key === "Escape") {
      setIsListClosed(true)
      // The drawer stays open.
      event.stopPropagation()
    } else {
      return
    }
    event.preventDefault()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isWaitingForNames) return
    // Someone who left still has their own name, but can't be told.
    const named = mentionsIn(message, everyone ?? [], chosen)
    const sent = mutateAsync({
      type: "comments",
      message,
      mentions: named.filter((code) =>
        people.some((person) => person.code === code)
      ),
    })
    // It shows at once. If that was wrong, people get their words back.
    setMessage("")
    setChosen([])
    setCursor(0)
    sent.catch(() => {
      setMessage((next) => next || message)
      setChosen((next) => [...next, ...chosen])
    })
  }

  return (
    <Form className="flex flex-col gap-2" onSubmit={handleSubmit}>
      <FormField
        id="comment"
        label="Comment"
        help="Type @ and a name to tell someone about it."
        problem={taskProblem(error)}
      >
        <Textarea
          ref={input}
          id="comment"
          placeholder="Write a comment"
          value={message}
          onChange={(event) => {
            setMessage(event.target.value)
            setCursor(event.target.selectionStart)
            setActive(0)
            setIsListClosed(false)
          }}
          onSelect={(event) => setCursor(event.currentTarget.selectionStart)}
          onKeyDown={handleKeyDown}
          maxLength={longestComment}
          autoComplete="off"
          aria-autocomplete="list"
          aria-controls={offered.length > 0 ? "comment-names" : undefined}
          aria-activedescendant={
            offered.length > 0 ? `comment-name-${current}` : undefined
          }
          required
        />
      </FormField>
      {offered.length > 0 && (
        <div
          id="comment-names"
          role="listbox"
          aria-label="People"
          className="rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {offered.map((person, index) => (
            <div
              key={person.code}
              id={`comment-name-${index}`}
              role="option"
              aria-selected={index === current}
              className={cn(
                "flex cursor-default items-center gap-2 rounded-md px-1.5 py-1 text-sm",
                index === current && "bg-accent text-accent-foreground"
              )}
              onPointerMove={() => setActive(index)}
              // The field keeps the cursor.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(person)}
            >
              <PersonName name={person.fullName} code={person.code} />
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {person.code}
              </span>
            </div>
          ))}
        </div>
      )}
      <Button
        type="submit"
        variant="outline"
        className="self-end"
        disabled={isWaitingForNames}
      >
        <SendIcon />
        Send
      </Button>
    </Form>
  )
}
