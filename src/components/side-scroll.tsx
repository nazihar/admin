import { useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { listAround } from "@/lib/show-in-list"

/**
 * What stands beside a page and scrolls on its own. It shows that it goes on:
 * with a scrollbar, a fade where it is cut off, and how many cards are left.
 */
export function SideScroll({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null)
  const [below, setBelow] = useState(0)

  useEffect(() => {
    const inside = content.current
    const list = inside && listAround(inside)
    if (!list) return
    const count = () => {
      const { bottom } = list.getBoundingClientRect()
      // A card counts as long as less than half of it is in sight.
      const left = [...inside.querySelectorAll("[data-card]")].filter(
        (card) => {
          const { top, height } = card.getBoundingClientRect()
          return top + height / 2 > bottom
        }
      )
      setBelow(left.length)
    }
    const watcher = new ResizeObserver(count)
    watcher.observe(list)
    watcher.observe(inside)
    list.addEventListener("scroll", count, { passive: true })
    return () => {
      watcher.disconnect()
      list.removeEventListener("scroll", count)
    }
  }, [])

  function goOn() {
    const list = content.current && listAround(content.current)
    list?.scrollBy({ top: list.clientHeight * 0.8, behavior: "smooth" })
  }

  return (
    // At its end, the page doesn't start to scroll instead.
    <ScrollArea className="-mx-1 flex min-h-0 flex-col *:data-[slot=scroll-area-viewport]:scroll-fade-y *:data-[slot=scroll-area-viewport]:overscroll-contain [&_[data-slot=scroll-area-thumb]]:bg-muted-foreground/50">
      <div
        ref={content}
        className="flex min-w-0 flex-col gap-4 py-1 pr-3.5 pl-1"
      >
        {children}
      </div>
      {below > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-background shadow-md dark:bg-background"
          onClick={goOn}
        >
          {below} more below
          <ArrowDownIcon />
        </Button>
      )}
    </ScrollArea>
  )
}
