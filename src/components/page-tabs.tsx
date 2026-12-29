import type { ComponentProps } from "react"

import { TabsList } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

/** The tabs of a page. On a phone they take the full width and are higher. */
export const PageTabs = ({
  className,
  ...props
}: ComponentProps<typeof TabsList>) => (
  <TabsList
    className={cn("max-md:h-11! max-md:w-full", className)}
    {...props}
  />
)
