import type { ReactNode } from "react"

import { PersonAvatar } from "@/components/person"
import type { MemoStep } from "../../shared/memos"

/** Everyone who signs a version in their order, and what happens with each. */
export function MemoSigners({
  steps,
  children,
}: {
  steps: MemoStep[]
  children: (step: MemoStep, index: number) => ReactNode
}) {
  return (
    <ol
      aria-label="Everyone, in their order"
      className="flex flex-col divide-y rounded-lg border px-3 text-sm"
    >
      {steps.map((step, index) => (
        <li key={step.id} className="flex items-center gap-3 py-2.5">
          <span className="w-3 text-muted-foreground tabular-nums">
            {index + 1}
          </span>
          <PersonAvatar name={step.person.fullName} code={step.person.code} />
          <div className="flex min-w-0 flex-col">
            <span className="break-words">{step.person.fullName}</span>
            <span className="text-xs text-muted-foreground">
              {children(step, index)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}
