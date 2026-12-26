import { useEffect, useRef, type ReactNode } from "react"

import { useFormProblem } from "@/components/form"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"

/** A labeled input. The problem, if there is one, takes the place of the help. */
export function FormField({
  id,
  label,
  help,
  problem,
  children,
}: {
  id: string
  label: string
  help?: string
  /** From the server, or a rule that the input itself can't have. */
  problem?: string | null
  children: ReactNode
}) {
  const field = useRef<HTMLDivElement>(null)
  const shown = useFormProblem(id) ?? problem
  const problemId = `${id}-problem`

  // Marks the input itself, which can be deep inside a choice or a group.
  useEffect(() => {
    const input = field.current?.querySelector(`#${CSS.escape(id)}`)
    if (!input || !shown) return
    input.setAttribute("aria-invalid", "true")
    input.setAttribute("aria-describedby", problemId)
    return () => {
      input.removeAttribute("aria-invalid")
      input.removeAttribute("aria-describedby")
    }
  })

  return (
    <Field ref={field} data-field={id} data-invalid={shown ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {shown ? (
        <FieldError id={problemId}>{shown}</FieldError>
      ) : (
        help && <FieldDescription>{help}</FieldDescription>
      )}
    </Field>
  )
}
