import {
  createContext,
  use,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { XIcon } from "lucide-react"
import { useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"

const phone = window.matchMedia("(max-width: 767px)")

/** Right from the start, so a drawer opens from the correct side. */
const useIsPhone = () =>
  useSyncExternalStore(
    (listen) => {
      phone.addEventListener("change", listen)
      return () => phone.removeEventListener("change", listen)
    },
    () => phone.matches
  )

const ModalContext = createContext<{
  title: string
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

/**
 * Something small that opens over the page it belongs to. It has an address
 * of its own, so links, the back button and reloading work as on a page. It
 * is a drawer, from the right on a computer and from the bottom on a phone. A
 * dialog is only for one or two short fields.
 */
export function Modal({
  title,
  parent,
  kind = "drawer",
  children,
}: {
  title: string
  /** The address of the page behind it. */
  parent: string
  kind?: "drawer" | "dialog"
  children: ReactNode
}) {
  const navigate = useNavigate()
  const isPhone = useIsPhone()
  const [isOpen, setIsOpen] = useState(true)
  const next = useRef(parent)

  function leave(to: string) {
    if (to.split("?")[0] !== parent.split("?")[0]) {
      void navigate(to, { replace: true })
      return
    }
    // First the usual closing movement, then the address.
    next.current = to
    setIsOpen(false)
  }

  const shared = {
    open: isOpen,
    onOpenChange: setIsOpen,
    onOpenChangeComplete: (open: boolean) => {
      if (!open) void navigate(next.current, { replace: true })
    },
  }
  const content = (
    <ModalContext value={{ title, leave }}>{children}</ModalContext>
  )

  return kind === "drawer" ? (
    <Drawer
      {...shared}
      swipeDirection={isPhone ? "down" : "right"}
      showSwipeHandle={isPhone}
    >
      {/* Keeps the field that someone types in above the phone's keyboard. */}
      <DrawerPrimitive.VirtualKeyboardProvider>
        <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:36rem]">
          <DrawerHeader className="px-12 pb-4 md:pl-4">
            <DrawerTitle>{title}</DrawerTitle>
          </DrawerHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 pt-1 [&>form:only-child]:flex-1">
            {content}
          </div>
          <DrawerClose
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="absolute top-2 right-2"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DrawerClose>
        </DrawerContent>
      </DrawerPrimitive.VirtualKeyboardProvider>
    </Drawer>
  ) : (
    <Dialog {...shared}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="-m-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {content}
        </div>
      </DialogContent>
    </Dialog>
  )
}
