import type { ReactNode } from "react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * Stand-ins with the shape of what is loading, so the page doesn't jump when
 * it arrives. Titles that are known already are shown at once.
 */
export function Loading({
  className = "flex flex-col gap-4",
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <div aria-label="Loading" aria-busy="true" className={className}>
      {children}
    </div>
  )
}

const times = (count: number, make: (index: number) => ReactNode) =>
  Array.from({ length: count }, (_, index) => make(index))

function CardFrame({
  title,
  children,
}: {
  title?: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{title ?? <Skeleton className="h-5 w-36" />}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

/** A card with labels and their values. */
export function DetailsSkeleton({
  title,
  rows = 4,
}: {
  title?: string
  rows?: number
}) {
  return (
    <CardFrame title={title}>
      <div className="grid gap-3 sm:grid-cols-2">
        {times(rows, (index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </CardFrame>
  )
}

/** A card with a list of rows, each with a second line. */
export function ListSkeleton({
  title,
  rows = 3,
  withAvatar = false,
}: {
  title?: string
  rows?: number
  withAvatar?: boolean
}) {
  return (
    <CardFrame title={title}>
      <div className="flex flex-col gap-2">
        {times(rows, (index) => (
          <div
            key={index}
            className="flex items-center gap-2.5 rounded-lg border px-3 py-2.5"
          >
            {withAvatar && (
              <Skeleton className="size-8 shrink-0 rounded-full" />
            )}
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3.5 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    </CardFrame>
  )
}

/** The fields of a form, without a card around them. */
export function FieldsSkeleton({ fields }: { fields: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {times(fields, (index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
    </div>
  )
}

/** One section of a form on a page. */
export function FormSkeleton({
  title,
  fields = 4,
}: {
  title?: string
  fields?: number
}) {
  return (
    <CardFrame title={title}>
      <FieldsSkeleton fields={fields} />
    </CardFrame>
  )
}

/** The picture, name and status at the top of a record. */
export function PersonSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <Skeleton className="size-10 rounded-full" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3.5 w-28" />
      </div>
      <Skeleton className="h-5 w-20 rounded-full" />
    </div>
  )
}
