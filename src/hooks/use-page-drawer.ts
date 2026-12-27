import { useLocation } from "react-router"

/**
 * For a drawer that opens over any page, so it is an addition to the page's
 * own address, such as "?new".
 */
export function usePageDrawer(name: string) {
  const { pathname, search } = useLocation()
  const address = new URLSearchParams(search)
  const value = address.get(name)
  address.delete(name)
  const page = address.size > 0 ? `${pathname}?${address}` : pathname

  return {
    /** Null while the drawer is closed. */
    value,
    /** The address of the page behind the drawer. */
    page,
    /** Opens the drawer over this page. */
    path: `${page}${address.size > 0 ? "&" : "?"}${name}`,
  }
}
