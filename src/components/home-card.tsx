import type { ReactNode } from "react"
import { Link } from "react-router"

import { ListCard } from "@/components/list-card"
import { buttonVariants } from "@/components/ui/button"
import {
  homeListPath,
  homeLists,
  shownOnHome,
  type HomeList,
} from "@/lib/home-lists"
import { cn } from "@/lib/utils"

/** The way from a card on the home page to its whole list. */
export function ViewAll({ to, count }: { to: string; count?: number }) {
  return (
    <Link
      to={to}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      View all{count !== undefined && ` ${count}`}
    </Link>
  )
}

/** The first rows of a list that opens in a drawer when there are more. */
export function HomeListCard<T>({
  list,
  empty = "",
  rows,
  children,
}: {
  list: HomeList
  empty?: string
  rows: T[]
  children: (row: T) => ReactNode
}) {
  return (
    <ListCard
      title={homeLists[list]}
      empty={empty}
      action={
        rows.length > shownOnHome && (
          <ViewAll to={homeListPath(list)} count={rows.length} />
        )
      }
    >
      {rows.slice(0, shownOnHome).map(children)}
    </ListCard>
  )
}
