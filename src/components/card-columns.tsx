import type { ReactNode } from "react"

/** Cards next to each other where there is room, so none gets too wide. */
export function CardColumns({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 @2xl:grid-cols-2">
      {children}
    </div>
  )
}
