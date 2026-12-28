import { useRef, type ComponentProps } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useIsSlow } from "@/hooks/use-is-slow"
import { useLockedFields } from "@/hooks/use-locked-fields"
import { cn } from "@/lib/utils"
import { waitingWords } from "@/lib/waiting-words"

/**
 * A button for what waits for the server. It keeps its color and size, shows a
 * spinner once that takes longer than a moment, and ignores further clicks.
 * Gray, by `disabled`, is only for what really can't be used.
 */
export function WaitingButton({
  isWaiting,
  waiting,
  disabled = false,
  className,
  children,
  ...props
}: ComponentProps<typeof Button> & {
  isWaiting: boolean
  /** What it says meanwhile, if its label doesn't tell. */
  waiting?: string
}) {
  const button = useRef<HTMLButtonElement>(null)
  const isShown = useIsSlow(isWaiting)
  const words = waiting ?? waitingWords(children)
  useLockedFields(button, isWaiting)

  return (
    <>
      <Button
        ref={button}
        {...props}
        className={cn("relative", className)}
        disabled={disabled || isWaiting}
        // Then it only ignores clicks, and keeps its look and the focus.
        focusableWhenDisabled={isWaiting}
        aria-busy={isWaiting || undefined}
        // Also for clicks on what is inside it, and never for what lies below.
        onClickCapture={(event) => {
          if (!isWaiting) return
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        {/* Its place stays, so that nothing beside it moves. */}
        <span
          className={cn(
            "inline-flex items-center gap-[inherit]",
            isShown && "opacity-0"
          )}
        >
          {children}
        </span>
        {isShown && (
          // Words that don't fit go to the next line, which is out of sight.
          <span
            aria-hidden="true"
            className="absolute inset-0 flex flex-wrap justify-center gap-x-1.5 overflow-hidden px-1 *:h-full"
          >
            <span className="flex items-center">
              <Spinner />
            </span>
            <span className="flex items-center">{words}</span>
          </span>
        )}
      </Button>
      {/* It is there before its words, so that screen readers notice them. */}
      {isWaiting && (
        <span role="status" className="sr-only">
          {isShown && words}
        </span>
      )}
    </>
  )
}
