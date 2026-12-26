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

export type Column<T> = {
  title: string
  cell: (row: T) => ReactNode
  /** The cell whose link covers the whole row. */
  isLink?: boolean
  isNumber?: boolean
  /** For a text that can be long, so it takes more than one line. */
  isLong?: boolean
}

const rowsLoading = 6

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
}) {
  if (rows?.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{empty.title}</EmptyTitle>
          {empty.help && <EmptyDescription>{empty.help}</EmptyDescription>}
        </EmptyHeader>
      </Empty>
    )
  }

  if (!rows) return <TableSkeleton columns={columns} />

  return (
    <>
      <ItemGroup aria-label={label} className="gap-2 md:hidden">
        {rows.map((row) => (
          <div key={keyOf(row)} className="contents">
            {card(row)}
          </div>
        ))}
      </ItemGroup>

      <div className="hidden rounded-lg border md:block">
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

type Title = Pick<Column<unknown>, "title" | "isLink" | "isNumber">

function Titles({ columns }: { columns: Title[] }) {
  return (
    <TableHeader>
      <TableRow>
        {columns.map(({ title, isNumber }) => (
          <TableHead
            key={title}
            className={isNumber ? "text-right" : undefined}
          >
            {title}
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
      <div className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => (
          <Skeleton key={row} className="h-15 rounded-lg" />
        ))}
      </div>
      <div className="hidden rounded-lg border md:block">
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
