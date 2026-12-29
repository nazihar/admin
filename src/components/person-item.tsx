import type { ReactNode } from "react"

import { PersonAvatar } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { ItemMedia } from "@/components/ui/item"

/** Something about a person, in a list. The whole row opens it. */
export const PersonItem = ({
  name,
  code,
  ...row
}: {
  name: string
  /** Their employee ID, which leads to their photo. */
  code: string | null | undefined
  /** Left out when there is nothing to open. */
  to?: string | null
  description: ReactNode
  badge?: ReactNode
}) => (
  <RowCard
    media={
      <ItemMedia>
        <PersonAvatar name={name} code={code} />
      </ItemMedia>
    }
    title={name}
    {...row}
  />
)
