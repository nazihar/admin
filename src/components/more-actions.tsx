import type { MouseEvent, ReactNode } from "react"
import { EllipsisIcon } from "lucide-react"
import { Link, Navigate, useLocation, useNavigate } from "react-router"

import { Modal, useLeave } from "@/components/modal"
import { buttonVariants } from "@/components/ui/button"
import { CloseMore } from "@/hooks/use-close-more"
import { usePhoneDrawer } from "@/hooks/use-page-drawer"
import { cn } from "@/lib/utils"

/** The page's rarer buttons on a phone, in a drawer behind "…" in the top bar. */
export function MoreActions({ children }: { children: ReactNode }) {
  const { value, page, path, onClosed } = usePhoneDrawer("more")
  const { pathname, search } = useLocation()

  // The last of them can go away while the drawer is open.
  if (!children) return value !== null && <Navigate to={page} replace />

  // A new memo shows its draft's address without going there. Closing the
  // drawer goes back, and has to find this same page.
  function keepPage() {
    const { location, history } = window
    if (location.pathname + location.search === pathname + search) return
    history.replaceState(history.state, "", pathname + search)
  }

  return (
    <>
      <Link
        to={path}
        onClick={keepPage}
        aria-label="More for this page"
        className={cn(buttonVariants({ variant: "outline" }), "size-10")}
      >
        <EllipsisIcon className="size-5" />
      </Link>
      {value !== null && (
        <Modal title="More for this page" parent={page} onClosed={onClosed}>
          <Buttons page={page}>{children}</Buttons>
        </Modal>
      )}
    </>
  )
}

function Buttons({ page, children }: { page: string; children: ReactNode }) {
  const navigate = useNavigate()
  const leave = useLeave()

  // Going back then leads to the page, not to this drawer.
  function followInPlace(event: MouseEvent) {
    const link = (event.target as Element).closest("a")
    if (!link || link.origin !== window.location.origin) return
    event.preventDefault()
    void navigate(link.pathname + link.search, { replace: true })
  }

  return (
    <CloseMore value={() => leave(page)}>
      <div
        onClickCapture={followInPlace}
        className="flex flex-col gap-2 *:min-h-11"
      >
        {children}
      </div>
    </CloseMore>
  )
}
