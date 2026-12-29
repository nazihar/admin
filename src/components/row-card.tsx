import type { ReactNode } from "react"
import { Link } from "react-router"

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { useIsPhone } from "@/hooks/use-is-phone"

/**
 * A row of any list on a phone, and of the short lists on a computer. The
 * whole row opens it. It always has the same order: a picture, the title, a
 * line about it, the badges, and the buttons at the right. Buttons that don't
 * fit there go below.
 */
export function RowCard({
  media,
  title,
  description,
  to,
  badge,
  buttons,
}: {
  /** Before the title, such as a photo, an icon or a checkbox. */
  media?: ReactNode
  title: ReactNode
  description?: ReactNode
  /** Left out when there is nothing to open. */
  to?: string | null
  badge?: ReactNode
  /** What can be done without opening it. */
  buttons?: ReactNode
}) {
  const isPhone = useIsPhone()
  // A link can't hold buttons, so then it is stretched over the row instead.
  const isStretched = !!to && !!buttons

  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        className={isStretched ? "relative has-[a:hover]:bg-muted" : undefined}
        render={to && !isStretched ? <Link to={to} /> : undefined}
      >
        {media}
        <ItemContent className="min-w-0 basis-40">
          <ItemTitle className="line-clamp-none break-words max-md:text-[0.9375rem]">
            {isStretched ? (
              <Link
                to={to}
                className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {title}
              </Link>
            ) : (
              title
            )}
          </ItemTitle>
          {description && (
            <ItemDescription className="line-clamp-none">
              {description}
            </ItemDescription>
          )}
          {isPhone && badge && (
            <div className="mt-0.5 flex flex-wrap gap-1">{badge}</div>
          )}
        </ItemContent>
        {!isPhone && badge && <ItemActions>{badge}</ItemActions>}
        {buttons && (
          <ItemActions className="relative z-10 ml-auto flex-wrap justify-end max-md:[&_a]:min-h-9 max-md:[&_button]:min-h-9 max-md:[&_button]:min-w-9">
            {buttons}
          </ItemActions>
        )}
      </Item>
    </div>
  )
}
