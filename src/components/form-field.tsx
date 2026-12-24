import type { ReactNode } from "react"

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
  problem?: string | null
  children: ReactNode
}) {
  return (
    <Field data-invalid={problem ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {problem ? (
        <FieldError>{problem}</FieldError>
      ) : (
        help && <FieldDescription>{help}</FieldDescription>
      )}
    </Field>
  )
}
