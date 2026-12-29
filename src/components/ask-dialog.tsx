import type { ReactNode } from "react"

import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useCloseMoreAfter } from "@/hooks/use-close-more"
import { buttonTones, type Tone } from "@/lib/status"

/** Asks once more before something that can't be undone or that others notice. */
export function AskDialog({
  isOpen,
  close,
  title,
  children,
  details,
  no = "Go back",
  yes,
  tone,
  problem,
  isPending,
  onYes,
}: {
  isOpen: boolean
  close: () => void
  title: string
  /** What happens after a yes. */
  children: ReactNode
  /** What the question is about, when there is more to show. */
  details?: ReactNode
  no?: string
  yes: ReactNode
  /** Color of the status it leads to. Left out when something is removed. */
  tone?: Tone
  problem?: ReactNode
  isPending: boolean
  onYes: () => void
}) {
  useCloseMoreAfter(isOpen)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
        </DialogHeader>
        {details}
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {problem}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {no}
          </Button>
          <WaitingButton
            variant={tone ? "default" : "destructive"}
            className={tone && buttonTones[tone]}
            isWaiting={isPending}
            onClick={onYes}
          >
            {yes}
          </WaitingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
