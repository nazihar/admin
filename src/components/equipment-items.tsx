import { Link } from "react-router"

import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { formatDate } from "@/lib/format"
import type { HeldEquipment } from "../../shared/equipment"

/** What a person has from the company. Only HR can open the details. */
export function EquipmentItems({
  equipment,
  canOpen,
}: {
  equipment: HeldEquipment[]
  canOpen: boolean
}) {
  return (
    <ItemGroup className="gap-2">
      {equipment.map(({ id, name, type, tag, givenOn }) => (
        <div role="listitem" key={id}>
          <Item
            variant="outline"
            size="sm"
            render={canOpen ? <Link to={`/equipment/${id}`} /> : undefined}
          >
            <ItemContent className="min-w-0">
              <ItemTitle>{name}</ItemTitle>
              <ItemDescription>
                {[type, tag].filter(Boolean).join(", ")}
              </ItemDescription>
              <span className="text-xs text-muted-foreground">
                Since {formatDate(givenOn)}
              </span>
            </ItemContent>
          </Item>
        </div>
      ))}
    </ItemGroup>
  )
}
