import { createContext, Fragment, use } from "react"
import { ChevronLeftIcon } from "lucide-react"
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
import { appName } from "../../shared/brand"

/** The place in the top bar where a page writes its breadcrumbs. */
export const BreadcrumbPlace = createContext<HTMLElement | null>(null)

export type Parent = { to: string; label: string }

/**
 * Where this page is, in the top bar. Every page has this, and it is also the
 * page's title. A phone only has room for the page and the way back.
 */
export function Breadcrumbs({
  parents = [],
  page,
}: {
  parents?: Parent[]
  page: string
}) {
  const place = use(BreadcrumbPlace)
  const parent = parents.at(-1)

  return (
    <>
      <title>{`${page} | ${appName}`}</title>
      {place &&
        createPortal(
          <Breadcrumb>
            <BreadcrumbList className="flex-nowrap">
              {parent && (
                <BreadcrumbItem className="md:hidden">
                  <BreadcrumbLink
                    aria-label={`Back to ${parent.label}`}
                    render={<Link to={parent.to} />}
                  >
                    <ChevronLeftIcon className="size-4" />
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
                <h1 className="truncate">
                  <BreadcrumbPage>{page}</BreadcrumbPage>
                </h1>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>,
          place
        )}
    </>
  )
}
