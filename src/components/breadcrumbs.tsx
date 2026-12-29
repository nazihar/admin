import { Fragment, use } from "react"
import { ArrowLeftIcon } from "lucide-react"
import { createPortal } from "react-dom"
import { Link } from "react-router"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { PagePlaces } from "@/components/page-places"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { appName } from "../../shared/brand"

export type Parent = { to: string; label: string }

/**
 * Where this page is, in the top bar. `PageHeader` shows it on every page. A
 * phone only has room for the way back and the page, or what kind of page it is.
 */
export function Breadcrumbs({
  parents = [],
  page,
  kind = page,
}: {
  parents?: Parent[]
  page: string
  /** Such as "Task", for a page whose own name is long. */
  kind?: string
}) {
  const place = use(PagePlaces).title
  const parent = parents.at(-1)

  return (
    <>
      <title>{`${page} | ${appName}`}</title>
      {place &&
        createPortal(
          <Breadcrumb>
            <BreadcrumbList className="flex-nowrap max-md:gap-3">
              {parent && (
                <BreadcrumbItem className="md:hidden">
                  <BreadcrumbLink
                    data-way-back
                    className={cn(
                      buttonVariants({ variant: "outline" }),
                      "size-10 text-foreground"
                    )}
                    aria-label={`Back to ${parent.label}`}
                    render={<Link to={parent.to} />}
                  >
                    <ArrowLeftIcon className="size-5" />
                  </BreadcrumbLink>
                </BreadcrumbItem>
              )}
              {parents.map(({ to, label }) => (
                <Fragment key={to}>
                  <BreadcrumbItem className="hidden shrink-0 md:inline-flex">
                    <BreadcrumbLink render={<Link to={to} />}>
                      {label}
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                </Fragment>
              ))}
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate max-md:text-lg max-md:font-semibold">
                  <span className="md:hidden">{kind}</span>
                  <span className="max-md:hidden">{page}</span>
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>,
          place
        )}
    </>
  )
}
