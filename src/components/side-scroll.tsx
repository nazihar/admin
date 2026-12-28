import type { ReactNode } from "react"

import { ScrollArea } from "@/components/ui/scroll-area"

/**
 * What stands beside a page and scrolls on its own. A scrollbar and a fade
 * where it is cut off show that it goes on.
 */
export const SideScroll = ({ children }: { children: ReactNode }) => (
  // At its end, the page doesn't start to scroll instead.
  <ScrollArea className="-mx-1 flex min-h-0 flex-col *:data-[slot=scroll-area-viewport]:scroll-fade-y *:data-[slot=scroll-area-viewport]:overscroll-contain [&_[data-slot=scroll-area-thumb]]:bg-muted-foreground/50">
    <div className="flex min-w-0 flex-col gap-4 py-1 pr-3.5 pl-1">
      {children}
    </div>
  </ScrollArea>
)
