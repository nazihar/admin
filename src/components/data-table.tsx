import type { ReactNode } from "react"
import { Link } from "react-router"

import { Loading } from "@/components/skeletons"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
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
}

const rowsLoading = 6

const usualSizes = { cards: "md:hidden", table: "hidden md:block" }
const wideSizes = { cards: "@4xl:hidden", table: "hidden @4xl:block" }
/** Fills the card, whose edge is the edge of the table then. */
const cardSizes = {
  cards: "@2xl:hidden",
  table:
    "hidden @2xl:block -m-(--card-spacing) rounded-none border-0 [&_:is(th,td):first-child]:pl-(--card-spacing) [&_:is(th,td):last-child]:pr-(--card-spacing)",
}

type Fit = {
  /** Has buttons at the end, so it stays cards until they all fit. */
  isWide?: boolean
  /** Stands in a TableCard. */
  isInCard?: boolean
}

const sizesFor = ({ isWide, isInCard }: Fit) =>
  isInCard ? cardSizes : isWide ? wideSizes : usualSizes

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
  empty,
  isWide,
  isInCard,
}: {
  label: string
  columns: Column<T>[]
  rows: T[] | undefined
  keyOf: (row: T) => string
  /** Where a row leads, if anywhere. */
  linkTo: (row: T) => string | null
  /** The row on a phone. It is a list item. */
  card: (row: T) => ReactNode
  empty: { title: string; help?: string }
} & Fit) {
  const sizes = sizesFor({ isWide, isInCard })
  if (rows?.length === 0) {
    if (isInCard) {
      return <p className="text-sm text-muted-foreground">{empty.title}</p>
    }
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{empty.title}</EmptyTitle>
          {empty.help && <EmptyDescription>{empty.help}</EmptyDescription>}
        </EmptyHeader>
      </Empty>
    )
  }

  if (!rows)
    return <TableSkeleton columns={columns} {...{ isWide, isInCard }} />

  return (
    <>
      <ItemGroup aria-label={label} className={cn("gap-2", sizes.cards)}>
        {rows.map((row) => (
          <div key={keyOf(row)} className="contents">
            {card(row)}
          </div>
        ))}
      </ItemGroup>

      <div className={cn("rounded-lg border", sizes.table)}>
        <Table aria-label={label}>
          <Titles columns={columns} />
          <TableBody>
            {rows.map((row) => (
              <DataRow
                key={keyOf(row)}
                row={row}
                columns={columns}
                to={linkTo(row)}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

type Title = Pick<Column<unknown>, "title" | "head" | "isLink" | "isNumber">

function Titles({ columns }: { columns: Title[] }) {
  return (
    <TableHeader>
      <TableRow>
        {columns.map(({ title, head, isNumber }) => (
          <TableHead
            key={title}
            className={isNumber ? "text-right" : undefined}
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
export function TableSkeleton({
  columns,
  ...fit
}: {
  columns: Title[]
} & Fit) {
  const sizes = sizesFor(fit)
  const rows = Array.from({ length: rowsLoading }, (_, index) => index)

  return (
    <Loading>
      <div className={cn("flex flex-col gap-2", sizes.cards)}>
        {rows.map((row) => (
          <Skeleton key={row} className="h-15 rounded-lg" />
        ))}
      </div>
      <div className={cn("rounded-lg border", sizes.table)}>
        <Table>
          <Titles columns={columns} />
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row}>
                {columns.map((column) => (
                  <TableCell key={column.title}>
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

const cellClasses = <T,>({ isLink, isNumber, isLong }: Column<T>) =>
  [
    isLink && "font-medium",
    isNumber && "text-right tabular-nums",
    isLong && "min-w-60 whitespace-normal",
  ]
    .filter(Boolean)
    .join(" ")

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
