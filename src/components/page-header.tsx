import { use, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Link } from "react-router"

import { Breadcrumbs, type Parent } from "@/components/breadcrumbs"
import { MoreActions } from "@/components/more-actions"
import { PagePlaces } from "@/components/page-places"
import { PersonAvatar } from "@/components/person"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsPhone } from "@/hooks/use-is-phone"
import { cn } from "@/lib/utils"

export type PageHeaderProps = {
  parents?: Parent[]
  /** The page's name in the top bar, which is usually its title too. */
  page: string
  /** Where the page's name needs more words when it stands alone. */
  title?: string
  /**
   * What a phone's top bar says instead, such as "Task". For a page whose name
   * is what someone wrote, which can be long, so it stands below the bar.
   */
  kind?: string
  /** On someone's record: their photo and name are the title. */
  person?: { name: string; code: string; to?: string }
  badge?: ReactNode
  /** A short line, only where it helps. */
  about?: ReactNode
  /** The day, month or year, on a page without a search or filters. */
  view?: ReactNode
  /** The page's other buttons. A phone has them behind "…". */
  actions?: ReactNode
  /** What people mostly do here, last in the row. */
  main?: ReactNode
  /**
   * Where a phone has it. Usually at the bottom of the screen, or on the page
   * itself where the bar with the plus is. "plus" leaves it to the plus.
   */
  mainOnPhone?: "bottom" | "page" | "plus"
  /** Until the page knows what it is about. */
  isLoading?: boolean
}

/**
 * The top of every page: where it is, its title, and its buttons on the same
 * row. What doesn't fit beside the title goes under it. On a phone the title is
 * in the top bar, and the main buttons of a page with a way back stay at the
 * bottom of the screen.
 */
export function PageHeader({
  parents = [],
  page,
  title = page,
  kind,
  person,
  badge,
  about,
  view,
  actions,
  main,
  mainOnPhone = parents.length > 0 ? "bottom" : "page",
  isLoading = false,
}: PageHeaderProps) {
  const isPhone = useIsPhone()
  const { more, bottom } = use(PagePlaces)
  const isTitleAbove = isPhone && !isLoading && !person && !kind
  const mainHere = !isPhone || mainOnPhone === "page" ? main : null
  const buttons = !isLoading && (isPhone ? mainHere : actions || mainHere)
  const hasWords = !isTitleAbove || badge || about

  return (
    <>
      <Breadcrumbs
        parents={parents}
        page={page}
        // What the menu opens has the same name there.
        kind={kind ?? (parents.length > 0 ? title : page)}
      />
      {isTitleAbove && <h1 className="sr-only">{title}</h1>}
      {(hasWords || view || buttons) && (
        // As high as a button, so one that comes later moves nothing.
        <div
          className={cn(
            "flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-3 max-md:min-h-0 print:hidden",
            // The line can turn out to have nothing to say.
            isTitleAbove &&
              !badge &&
              !view &&
              !buttons &&
              "has-[[data-about]:empty]:hidden"
          )}
        >
          {hasWords && (
            <div className="flex min-w-0 flex-1 basis-40 items-center gap-3">
              {person && !isLoading && (
                <PersonAvatar name={person.name} code={person.code} size="lg" />
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
                  {!isTitleAbove && (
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
                  )}
                  {!isLoading && badge}
                </div>
                {isLoading ? (
                  <Skeleton className="h-4 w-28" />
                ) : (
                  about && (
                    <div data-about className="text-sm text-muted-foreground">
                      {about}
                    </div>
                  )
                )}
              </div>
            </div>
          )}
          {(view || buttons) && (
            <div
              className={cn(
                "flex flex-wrap items-center gap-2",
                view && "w-full sm:w-auto"
              )}
            >
              {view}
              {!isLoading && !isPhone && actions}
              {!isLoading && mainHere}
            </div>
          )}
        </div>
      )}
      {isPhone &&
        !isLoading &&
        more &&
        createPortal(<MoreActions>{actions}</MoreActions>, more)}
      {isPhone &&
        mainOnPhone === "bottom" &&
        !isLoading &&
        main &&
        bottom &&
        createPortal(
          // A problem that a button reports takes a line of its own.
          <div className="flex flex-wrap gap-2 border-t bg-background p-3 *:h-12 *:flex-1 *:text-base [&>p]:h-auto [&>p]:basis-full [&>p]:text-sm">
            {main}
          </div>,
          bottom
        )}
    </>
  )
}
