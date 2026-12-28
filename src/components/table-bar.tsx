import type { ReactNode } from "react"
import { SearchIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"

/**
 * The row above every table, always in the same order: the search, the filters
 * and Reset on the left, and on the right what changes the whole view, such as
 * the month.
 */
export function TableBar({
  search,
  children,
  isFiltered = false,
  onReset,
  view,
}: {
  search?: {
    label: string
    placeholder: string
    value: string
    onChange: (value: string) => void
  }
  /** The filters. */
  children?: ReactNode
  /** Whether a filter is chosen. A search counts by itself. */
  isFiltered?: boolean
  /** Clears the search and every filter. */
  onReset?: () => void
  /** Such as a month, or a list and a board. */
  view?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      {(search || children) && (
        <div className="flex min-w-0 basis-full flex-wrap items-center gap-2 md:flex-1 md:basis-0">
          {search && (
            <InputGroup className="w-full sm:w-60">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label={search.label}
                placeholder={search.placeholder}
                value={search.value}
                onChange={(event) => search.onChange(event.target.value)}
              />
            </InputGroup>
          )}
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
