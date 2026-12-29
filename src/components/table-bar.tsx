import type { ReactNode } from "react"
import { SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { InFilterDrawer } from "@/components/faceted-filter"
import { stickyFooter } from "@/components/form-footer"
import { Modal, useLeave } from "@/components/modal"
import { Button, buttonVariants } from "@/components/ui/button"
import { DrawerFooter } from "@/components/ui/drawer"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useIsPhone } from "@/hooks/use-is-phone"
import { usePhoneDrawer } from "@/hooks/use-page-drawer"
import { cn } from "@/lib/utils"

type SearchProps = {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}

/**
 * The row above every table, always in the same order: the search, the filters
 * and Reset on the left, and on the right what changes the whole view, such as
 * the month. A phone has the filters in a drawer behind one button.
 */
export function TableBar({
  search,
  children,
  isFiltered = false,
  onReset,
  view,
}: {
  search?: SearchProps
  /** The filters. */
  children?: ReactNode
  /** Whether a filter is chosen. A search counts by itself. */
  isFiltered?: boolean
  /** Clears the search and every filter. */
  onReset?: () => void
  /** Such as a month, or a list and a board. */
  view?: ReactNode
}) {
  if (useIsPhone()) {
    return (
      <div className="flex flex-wrap gap-2">
        {search && <Search {...search} className="h-11 min-w-0 flex-1" />}
        {children && (
          <PhoneFilters
            isFiltered={isFiltered}
            hasWords={!!search?.value}
            onReset={onReset}
          >
            {children}
          </PhoneFilters>
        )}
        {view && (
          <div className="flex w-full flex-wrap items-center gap-2">{view}</div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      {(search || children) && (
        <div className="flex min-w-0 basis-full flex-wrap items-center gap-2 md:flex-1 md:basis-0">
          {search && <Search {...search} className="w-full sm:w-60" />}
          {children}
          {(isFiltered || search?.value) && onReset && (
            <Button type="button" variant="outline" onClick={onReset}>
              <XIcon />
              Reset
            </Button>
          )}
        </div>
      )}
      {view && (
        <div className="flex flex-wrap items-center gap-2 md:ml-auto">
          {view}
        </div>
      )}
    </div>
  )
}

const Search = ({
  label,
  placeholder,
  value,
  onChange,
  className,
}: SearchProps & { className: string }) => (
  <InputGroup className={className}>
    <InputGroupAddon>
      <SearchIcon />
    </InputGroupAddon>
    <InputGroupInput
      type="search"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </InputGroup>
)

/** Every choice shows in the list behind it at once, and stays when it closes. */
function PhoneFilters({
  isFiltered,
  hasWords,
  onReset,
  children,
}: {
  isFiltered: boolean
  /** In the search, which Reset clears too. */
  hasWords: boolean
  onReset?: () => void
  children: ReactNode
}) {
  const { value, page, path, onClosed } = usePhoneDrawer("filters")

  return (
    <>
      <Link
        to={path}
        aria-label={isFiltered ? "Filter, in use" : "Filter"}
        className={cn(buttonVariants({ variant: "outline" }), "h-11 px-3.5")}
      >
        <SlidersHorizontalIcon />
        Filter
        {isFiltered && <span className="size-2 rounded-full bg-primary" />}
      </Link>
      {value !== null && (
        <Modal title="Filter" parent={page} onClosed={onClosed} isSavedAtOnce>
          <InFilterDrawer value={true}>{children}</InFilterDrawer>
          <FilterFooter
            page={page}
            canReset={isFiltered || hasWords}
            onReset={onReset}
          />
        </Modal>
      )}
    </>
  )
}

function FilterFooter({
  page,
  canReset,
  onReset,
}: {
  page: string
  canReset: boolean
  onReset?: () => void
}) {
  const leave = useLeave()
  return (
    <DrawerFooter className={stickyFooter}>
      <Button onClick={() => leave(page)}>Show results</Button>
      {onReset && (
        <Button variant="outline" disabled={!canReset} onClick={onReset}>
          <XIcon />
          Reset
        </Button>
      )}
    </DrawerFooter>
  )
}
