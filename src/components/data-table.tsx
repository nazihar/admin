import { Fragment, type ReactNode } from "react"
import { Link } from "react-router"

import { EmptyState, type EmptyWords } from "@/components/empty-state"
import { Loading } from "@/components/skeletons"
import { ItemGroup } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"

export type Column<T> = {
  title: string
  /** Shown instead of the title, such as a checkbox for all rows. */
  head?: ReactNode
  cell: (row: T) => ReactNode
  /** The cell whose link covers the whole row. */
  isLink?: boolean
  isNumber?: boolean
  /** For a text that can be long, so it takes more than one line. */
  isLong?: boolean
  /** For names next to a long text, so they leave it room. */
  isShort?: boolean
  /** Left out of a narrower table, so what matters most fits. */
  from?: keyof typeof shownFrom
}

const rowsLoading = 6

/** The one width where every list changes, as the menu does. */
const onPhone = "md:hidden"
const onComputer = "hidden md:block"

/** The same box for every table. The page never shows through it. */
const box = "@container overflow-hidden rounded-lg border bg-card"

const shownFrom = {
  medium: "hidden @2xl:table-cell",
  large: "hidden @4xl:table-cell",
}

/**
 * A list that is a table on a computer and short cards on a phone. Without
 * rows it shows that they are loading, in the same columns.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  keyOf,
  linkTo,
  card,
  groupOf,
  empty,
}: {
  label: string
  columns: Column<T>[]
  rows: T[] | undefined
  keyOf: (row: T) => string
  /** Where a row leads, if anywhere. */
  linkTo: (row: T) => string | null
  /** The row on a phone. It is a list item. */
  card: (row: T) => ReactNode
  /** Rows with the same group follow each other, under its name. */
  groupOf?: (row: T) => string
  empty: EmptyWords
}) {
  if (rows?.length === 0) return <EmptyState {...empty} />
  if (!rows) return <TableSkeleton columns={columns} />

  /** The group's name above its first row. */
  const startsGroup = (row: T, index: number) => {
    const group = groupOf?.(row)
    return index === 0 || group !== groupOf?.(rows[index - 1]) ? group : null
  }

  return (
    <>
      <ItemGroup aria-label={label} className={cn("gap-2", onPhone)}>
        {rows.map((row, index) => {
          const group = startsGroup(row, index)
          return (
            <div key={keyOf(row)} className="contents">
              {group && (
                <h2 className="mt-2 text-sm font-semibold first:mt-0">
                  {group}
                </h2>
              )}
              {card(row)}
            </div>
          )
        })}
      </ItemGroup>

      <div className={cn(box, onComputer)}>
        <Table aria-label={label}>
          <Titles columns={columns} />
          <TableBody>
            {rows.map((row, index) => {
              const group = startsGroup(row, index)
              return (
                <Fragment key={keyOf(row)}>
                  {group && (
                    <TableRow className="hover:bg-transparent">
                      <TableHead
                        scope="colgroup"
                        colSpan={columns.length}
                        className="bg-muted/50 font-semibold"
                      >
                        {group}
                      </TableHead>
                    </TableRow>
                  )}
                  <DataRow row={row} columns={columns} to={linkTo(row)} />
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

type Title = Pick<
  Column<unknown>,
  "title" | "head" | "isLink" | "isNumber" | "from"
>

function Titles({ columns }: { columns: Title[] }) {
  return (
    <TableHeader className="bg-muted">
      <TableRow className="hover:bg-transparent">
        {columns.map(({ title, head, isNumber, from }) => (
          <TableHead
            key={title}
            className={cn(
              "font-semibold whitespace-normal",
              isNumber && "text-right",
              from && shownFrom[from]
            )}
          >
            {head ?? title}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  )
}

const shapeOf = ({ isLink, isNumber }: Title) =>
  isNumber ? "ml-auto h-5 w-8" : isLink ? "h-5 w-40" : "h-5 w-24"

/** The table while it loads, with its real titles. */
export function TableSkeleton({ columns }: { columns: Title[] }) {
  const rows = Array.from({ length: rowsLoading }, (_, index) => index)

  return (
    <Loading>
      <div className={cn("flex flex-col gap-2", onPhone)}>
        {rows.map((row) => (
          <Skeleton key={row} className="h-15 rounded-lg" />
        ))}
      </div>
      <div className={cn(box, onComputer)}>
        <Table>
          <Titles columns={columns} />
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row}>
                {columns.map((column) => (
                  <TableCell
                    key={column.title}
                    className={column.from && shownFrom[column.from]}
                  >
                    <Skeleton className={shapeOf(column)} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Loading>
  )
}

const cellClasses = <T,>({
  isLink,
  isNumber,
  isLong,
  isShort,
  from,
}: Column<T>) =>
  cn(
    isLink && "min-w-32 font-medium whitespace-normal",
    isNumber && "text-right tabular-nums",
    isLong && "min-w-24 whitespace-normal @2xl:min-w-60",
    isShort && "min-w-20 whitespace-normal",
    from && shownFrom[from]
  )

function DataRow<T>({
  row,
  columns,
  to,
}: {
  row: T
  columns: Column<T>[]
  to: string | null
}) {
  return (
    <TableRow className="relative">
      {columns.map((column) => (
        <TableCell key={column.title} className={cellClasses(column)}>
          {column.isLink && to ? (
            // The link is stretched over the whole row.
            <Link
              to={to}
              className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
            >
              {column.cell(row)}
            </Link>
          ) : (
            column.cell(row)
          )}
        </TableCell>
      ))}
    </TableRow>
  )
}
