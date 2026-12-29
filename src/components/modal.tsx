import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react"
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { useNavigate, useResolvedPath } from "react-router"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { useIsPhone } from "@/hooks/use-is-phone"

type Kind = "drawer" | "dialog"

const ModalContext = createContext<{
  kind: Kind
  leave: (to: string) => void
} | null>(null)

/** The drawer or dialog around a form. Empty on a page. */
export const useModal = () => use(ModalContext)

/** Goes on from a form, and closes the drawer or dialog that it is in. */
export function useLeave() {
  const navigate = useNavigate()
  const modal = useModal()
  return modal?.leave ?? ((to: string) => void navigate(to))
}

type ModalProps = {
  title: string
  /** A short line under it, such as what the form is about. */
  about?: string
  /** The address of the page or drawer behind it. */
  parent: string
  kind?: Kind
  /** Only shows something, so it needs a button of its own to close it. */
  isDetails?: boolean
  /** Nothing gets lost when it closes, also after changes. */
  isSavedAtOnce?: boolean
  /** Goes to the page behind it, instead of taking the place of its address. */
  onClosed?: (to: string) => void
  children: ReactNode
}

/**
 * Something small that opens over the page it belongs to. It has an address
 * of its own, so links, the back button and reloading work as on a page. It
 * is a drawer, from the right on a computer and from the bottom on a phone. A
 * dialog is only for one or two short fields.
 */
export function Modal(props: ModalProps) {
  // Each address starts a new one, also while the last one is still closing.
  return <OneModal key={useResolvedPath("").pathname} {...props} />
}

/** Floats beside the edges, like the drawer in shadcn/ui's own examples. */
const floating =
  "border border-popover shadow-xl [--drawer-bleed-background:transparent] [--drawer-inset:--spacing(2)] data-[swipe-direction=down]:rounded-[24px] data-[swipe-direction=down]:border data-[swipe-direction=right]:rounded-[24px] data-[swipe-direction=right]:border dark:border-border"

function OneModal({
  title,
  about,
  parent,
  kind = "drawer",
  isDetails = false,
  isSavedAtOnce = false,
  onClosed,
  children,
}: ModalProps) {
  const navigate = useNavigate()
  const isPhone = useIsPhone()
  const [isOpen, setIsOpen] = useState(false)
  /** The address that it closes at. */
  const closingAt = useRef<string>(null)
  const next = useRef(parent)
  const isChanged = useRef(false)

  // What is open from the start appears at once, so it opens a moment later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsOpen(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  function close() {
    closingAt.current = window.location.pathname
    setIsOpen(false)
  }

  function leave(to: string) {
    if (to.split("?")[0] !== parent.split("?")[0]) {
      void navigate(to, { replace: true })
      return
    }
    // First the usual closing movement, then the address.
    next.current = to
    close()
  }

  function markChanged(event: ChangeEvent<HTMLDivElement>) {
    isChanged.current = true
    // A drawer behind this one has not changed.
    event.stopPropagation()
  }

  const shared = {
    open: isOpen,
    onOpenChange: (
      open: boolean,
      details: { reason: string; cancel: () => void }
    ) => {
      if (open) return
      // A slip beside the form must not lose what someone filled in.
      const isSlip = ["outside-press", "swipe"].includes(details.reason)
      if (isSlip && isChanged.current && !isSavedAtOnce) details.cancel()
      else close()
    },
    onOpenChangeComplete: (open: boolean) => {
      // Someone may have followed a link behind it while it closed. The
      // address knows that before the page does.
      if (!open && closingAt.current === window.location.pathname) {
        if (onClosed) onClosed(next.current)
        else void navigate(next.current, { replace: true })
      }
    },
  }
  const content = (
    <ModalContext value={{ kind, leave }}>{children}</ModalContext>
  )

  return kind === "drawer" ? (
    <Drawer
      {...shared}
      swipeDirection={isPhone ? "down" : "right"}
      showSwipeHandle={isPhone}
    >
      {/* Keeps the field that someone types in above the phone's keyboard. */}
      <DrawerPrimitive.VirtualKeyboardProvider>
        <DrawerContent className={floating}>
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            {about && <DrawerDescription>{about}</DrawerDescription>}
          </DrawerHeader>
          <div
            onChange={markChanged}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>form:last-child]:flex-1"
          >
            {content}
          </div>
          {isDetails ? (
            <DrawerFooter className="max-md:*:h-11">
              <DrawerClose render={<Button variant="outline" />}>
                Close
              </DrawerClose>
            </DrawerFooter>
          ) : (
            // For screen readers, also when a form could not be loaded.
            <DrawerClose className="sr-only">Close</DrawerClose>
          )}
        </DrawerContent>
      </DrawerPrimitive.VirtualKeyboardProvider>
    </Drawer>
  ) : (
    <Dialog {...shared}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>{title}</DialogTitle>
          {about && <DialogDescription>{about}</DialogDescription>}
        </DialogHeader>
        <div
          onChange={markChanged}
          className="-m-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
        >
          {content}
        </div>
      </DialogContent>
    </Dialog>
  )
}
