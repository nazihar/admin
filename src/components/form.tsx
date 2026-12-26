import {
  createContext,
  use,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react"

import { problemOf, type Control } from "@/lib/form-problems"

/** What is wrong with each field, by its id. */
type Problems = Record<string, string>

const ProblemsContext = createContext<Problems>({})

/** What the form around a field found wrong with it. */
export const useFormProblem = (id: string): string | undefined =>
  use(ProblemsContext)[id]

/** The first problem of every field in the form. */
function problemsIn(form: HTMLFormElement): Problems {
  const problems: Problems = {}
  for (const control of form.elements) {
    // Choices keep their value in a hidden input next to the visible one.
    const id = control.closest<HTMLElement>("[data-field]")?.dataset.field
    if (!id || problems[id] || !("validity" in control)) continue
    const problem = problemOf(control as unknown as Control)
    if (problem) problems[id] = problem
  }
  return problems
}

/**
 * A form that shows what is wrong in red under each field, instead of the
 * browser's own bubbles. The rules are the usual attributes of the inputs,
 * such as required, min and type. A field gets checked when the form is sent,
 * and again after each change until it is right.
 */
export function Form({
  onSubmit,
  onChange,
  onFocus,
  onBlur,
  ...props
}: Omit<ComponentProps<"form">, "onSubmit"> & {
  /** Called only when every field is right. */
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const form = useRef<HTMLFormElement>(null)
  const [problems, setProblems] = useState<Problems>({})

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    // React also passes on what happens in a dialog that opens from the form.
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    const found = problemsIn(event.currentTarget)
    setProblems(found)
    const [first] = Object.keys(found)
    if (first === undefined) return onSubmit(event)
    event.currentTarget
      .querySelector<HTMLElement>(`#${CSS.escape(first)}`)
      ?.focus()
  }

  /** Waits a moment, because a choice reaches its input after the event. */
  function checkAgain() {
    if (Object.keys(problems).length === 0) return
    setTimeout(() => {
      if (!form.current) return
      const found = problemsIn(form.current)
      setProblems((earlier) =>
        Object.fromEntries(
          Object.keys(earlier).flatMap((id) =>
            found[id] ? [[id, found[id]]] : []
          )
        )
      )
    })
  }

  return (
    <ProblemsContext value={problems}>
      <form
        ref={form}
        noValidate
        onSubmit={handleSubmit}
        onChange={(event) => {
          onChange?.(event)
          checkAgain()
        }}
        onFocus={(event) => {
          onFocus?.(event)
          checkAgain()
        }}
        onBlur={(event) => {
          onBlur?.(event)
          checkAgain()
        }}
        {...props}
      />
    </ProblemsContext>
  )
}
