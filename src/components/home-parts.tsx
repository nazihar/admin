import { Children, type ReactNode } from "react"
import { ChevronRightIcon, type LucideIcon } from "lucide-react"
import { Link } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { cn } from "@/lib/utils"

/** One of the cards at the bottom, which are as high as each other. */
export function SmallCard({
  title,
  empty,
  action,
  children,
}: {
  title: string
  /** What to say when there are no lines. */
  empty: string
  action?: ReactNode
  children: ReactNode
}) {
  const isEmpty = Children.toArray(children).length === 0

  return (
    <Card
      role="group"
      aria-label={title}
      className={cn("gap-0", !isEmpty && "pb-0")}
    >
      <CardHeader className="min-h-11.25 border-b">
        <CardTitle>{title}</CardTitle>
        {action && <CardAction className="flex gap-2">{action}</CardAction>}
      </CardHeader>
      <CardContent className={cn("flex-1", isEmpty ? "flex pt-4" : "px-0")}>
        {isEmpty ? <EmptyState title={empty} /> : <Lines>{children}</Lines>}
      </CardContent>
    </Card>
  )
}

/** Rows with a line between them, instead of a box around each. */
export const Lines = ({ children }: { children: ReactNode }) => (
  <div role="list" className="divide-y">
    {Children.map(
      children,
      (child) => child && <div role="listitem">{child}</div>
    )}
  </div>
)

export const SmallLink = ({
  to,
  label,
  children,
}: {
  to: string
  /** Where the words alone say too little. */
  label?: string
  children: ReactNode
}) => (
  <Link
    to={to}
    aria-label={label}
    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
  >
    {children}
  </Link>
)

export type HomeCount = {
  icon: LucideIcon
  label: string
  count: number
  to: string
}

/** A number that leads to its page: a line, or on a computer also a tile. */
export function CountLine({
  icon: Icon,
  label,
  count,
  to,
  isTile = false,
}: HomeCount & { isTile?: boolean }) {
  return (
    <Item
      className={cn(
        "h-full flex-nowrap rounded-none border-0 px-4",
        isTile && "@4xl:py-4"
      )}
      render={<Link to={to} />}
    >
      <ItemMedia variant="icon" className="text-muted-foreground">
        <Icon />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none font-normal">{label}</ItemTitle>
      </ItemContent>
      <ItemActions>
        <span
          className={cn("font-medium tabular-nums", isTile && "@4xl:text-lg")}
        >
          {count}
        </span>
        <ChevronRightIcon className="size-4 text-muted-foreground" />
      </ItemActions>
    </Item>
  )
}
