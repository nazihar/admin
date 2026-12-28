import type { ReactNode } from "react"
import { Link } from "react-router"

import { Breadcrumbs, type Parent } from "@/components/breadcrumbs"
import { PersonAvatar } from "@/components/person"
import { Skeleton } from "@/components/ui/skeleton"

export type PageHeaderProps = {
  parents?: Parent[]
  /** The page's name in the top bar, which is usually its title too. */
  page: string
  /** Where the page's name needs more words when it stands alone. */
  title?: string
  /** On someone's record: their photo and name are the title. */
  person?: { name: string; code: string; to?: string }
  badge?: ReactNode
  /** A short line, only where it helps. */
  about?: ReactNode
  /** The page's buttons, with the main one last. */
  actions?: ReactNode
  /** Until the page knows what it is about. */
  isLoading?: boolean
}

/**
 * The top of every page: where it is, its title, and its buttons on the same
 * row. The buttons go under the title where they don't fit beside it.
 */
export function PageHeader({
  parents,
  page,
  title = page,
  person,
  badge,
  about,
  actions,
  isLoading = false,
}: PageHeaderProps) {
  return (
    <>
      <Breadcrumbs parents={parents} page={page} />
      {/* As high as a button, so one that comes later moves nothing. */}
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-3 print:hidden">
        <div className="flex min-w-0 flex-1 basis-40 items-center gap-3">
          {person && !isLoading && (
            <PersonAvatar name={person.name} code={person.code} size="lg" />
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="min-w-0 text-xl font-semibold tracking-tight break-words">
                {isLoading ? (
                  <Skeleton className="h-7 w-40" />
                ) : person?.to ? (
                  <Link to={person.to} className="hover:underline">
                    {person.name}
                  </Link>
                ) : (
                  (person?.name ?? title)
                )}
              </h1>
              {!isLoading && badge}
            </div>
            {isLoading ? (
              <Skeleton className="h-4 w-28" />
            ) : (
              about && (
                <div className="text-sm text-muted-foreground">{about}</div>
              )
            )}
          </div>
        </div>
        {actions && !isLoading && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </>
  )
}
