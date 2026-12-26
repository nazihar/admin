import { useId, type ReactNode } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"

/** One titled part of a form, in its own card. */
export function FormSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const titleId = useId()

  return (
    <Card role="group" aria-labelledby={titleId}>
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
