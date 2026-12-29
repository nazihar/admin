import { useEffect, useRef } from "react"
import { useLocation, useNavigate, useNavigationType } from "react-router"

/** These lead elsewhere, so another drawer opens in their place. */
const passing = ["menu", "create", "more", "filters"]

/**
 * Marks an address that takes the place of the drawer's, but that the page
 * has to read, such as after a choice in the menu.
 */
export const chosenInDrawer = { isChosenInDrawer: true }

/** The address without the drawers over it. */
function pageBehind(pathname: string, search: string, drawers: string[]) {
  const address = new URLSearchParams(search)
  for (const one of drawers) address.delete(one)
  return address.size > 0 ? `${pathname}?${address}` : pathname
}

/**
 * What a page wrote in the address since a phone's drawer opened. The router
 * knows it a moment after the browser, which is too late for a quick step back.
 */
let written: string | null = null

export function noteWritten() {
  const { pathname, search } = window.location
  written = pageBehind(pathname, search, passing)
}

/**
 * For a drawer that opens over any page, so it is an addition to the page's
 * own address, such as "?new".
 */
export function usePageDrawer(name: string) {
  const { pathname, search } = useLocation()
  const value = new URLSearchParams(search).get(name)
  const page = pageBehind(pathname, search, [name, ...passing])

  return {
    /** Null while the drawer is closed. */
    value,
    /** The address of the page behind the drawer. */
    page,
    /** Opens the drawer over this page. */
    path: `${page}${page.includes("?") ? "&" : "?"}${name}`,
  }
}

/**
 * For the drawers of a phone, where people close things with the back button.
 * Closing one goes back, so it leaves nothing behind in the history, and the
 * next step back leaves the page. What was chosen in it stays.
 */
export function usePhoneDrawer(name: string) {
  const drawer = usePageDrawer(name)
  const { value, page } = drawer
  const isOpen = value !== null
  const kind = useNavigationType()
  const navigate = useNavigate()
  const wasOpen = useRef(false)
  /** Whether the page behind it is the step before it. */
  const isOverPage = useRef(false)
  /** The address to end up at. */
  const latest = useRef(page)

  useEffect(() => {
    if (isOpen) {
      if (!wasOpen.current) {
        isOverPage.current = kind === "PUSH"
        written = null
      }
      latest.current = page
    } else if (wasOpen.current && kind === "POP") {
      const to = written ?? latest.current
      if (page !== to && page.split("?")[0] === to.split("?")[0]) {
        void navigate(to, { replace: true, state: chosenInDrawer })
      }
    }
    wasOpen.current = isOpen
  }, [isOpen, kind, page, navigate])

  return {
    ...drawer,
    /** For the `Modal`, once it has closed. */
    onClosed: (to: string) => {
      latest.current = to
      written = null
      if (isOverPage.current) void navigate(-1)
      else void navigate(to, { replace: true })
    },
  }
}
