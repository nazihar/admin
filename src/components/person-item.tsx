import type { ReactNode } from "react"
import { Link } from "react-router"

import { PersonAvatar } from "@/components/person"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"

/** Something about a person, in a list. The whole row opens it. */
export function PersonItem({
  name,
  code,
  to,
  description,
  badge,
}: {
  name: string
  /** Their employee ID, which leads to their photo. */
  code: string | null | undefined
  to: string
  description: ReactNode
  badge?: ReactNode
}) {
  return (
    <div role="listitem">
      <Item variant="outline" size="sm" render={<Link to={to} />}>
        <ItemMedia>
          <PersonAvatar name={name} code={code} />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>{name}</ItemTitle>
          <ItemDescription className="line-clamp-none">
            {description}
          </ItemDescription>
        </ItemContent>
        {badge && <ItemActions>{badge}</ItemActions>}
      </Item>
    </div>
  )
}
