import type { ComponentProps } from "react"

import { ItemGroup } from "@/components/ui/item"
import { cn } from "@/lib/utils"

/**
 * Rows under each other. On a phone they share one box with lines between
 * them, and on a computer each has a box of its own.
 */
export const RowList = ({
  className,
  ...props
}: ComponentProps<typeof ItemGroup>) => (
  <ItemGroup
    className={cn(
      "gap-2",
      // In a card, the lines go from edge to edge instead of a box in a box.
      "max-md:in-data-[slot=card-content]:-mx-4 max-md:in-data-[slot=card-content]:w-auto max-md:in-data-[slot=card-content]:rounded-none max-md:in-data-[slot=card-content]:border-x-0 max-md:in-data-[slot=card-content]:border-b-0 max-md:in-data-[slot=card-content]:only:-my-4 max-md:in-data-[slot=card-content]:only:border-t-0",
      "max-md:gap-0! max-md:overflow-hidden max-md:rounded-xl max-md:border max-md:[&_[data-slot=item]]:rounded-none max-md:[&_[data-slot=item]]:border-0 max-md:[&_[data-slot=item]]:px-4 max-md:[&_[data-slot=item]]:py-3 max-md:[&>*:not(:first-child)]:border-t!",
      className
    )}
    {...props}
  />
)
