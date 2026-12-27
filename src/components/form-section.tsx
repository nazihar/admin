import { useId, type ReactNode } from "react"

import { useModal } from "@/components/modal"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field"

/** One titled part of a form. On a page it has its own card. */
export function FormSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const titleId = useId()
  const modal = useModal()

  if (modal) {
    // A form with one part needs no other title than the one at the top.
    return (
      <FieldSet
        aria-label={title}
        className="not-first-of-type:border-t not-first-of-type:pt-4 only-of-type:*:data-[slot=field-legend]:hidden"
      >
        <FieldLegend className="float-left w-full">{title}</FieldLegend>
        <FieldGroup className="gap-4">{children}</FieldGroup>
      </FieldSet>
    )
  }
  return (
    <Card
      role="group"
      aria-labelledby={titleId}
      // Otherwise nothing in it could stay in sight while the page scrolls.
      className="has-data-sticky:overflow-visible"
    >
      <CardHeader className="border-b">
        <CardTitle id={titleId}>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <FieldGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {children}
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
