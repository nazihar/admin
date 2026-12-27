import type { ReactNode } from "react"

/**
 * Cards in two columns where there is room, so none gets too wide. They fill
 * the first column and then the second one, so a short card next to a long one
 * leaves no gap.
 */
export function CardColumns({ children }: { children: ReactNode }) {
  return (
    <div className="gap-4 *:break-inside-avoid *:not-last:mb-4 @2xl:columns-2">
      {children}
    </div>
  )
}
