import { useLocation } from "react-router"

const name = "new"

/**
 * The drawer for a new request opens over any page, so it is an addition to
 * the page's own address: "?new" to choose a type, and "?new=leave" for one.
 */
export function useNewRequest() {
  const { pathname, search } = useLocation()
  const address = new URLSearchParams(search)
  const chosen = address.get(name)
  address.delete(name)
  const page = address.size > 0 ? `${pathname}?${address}` : pathname

  return {
    /** Empty while nothing is chosen, and null while the drawer is closed. */
    chosen,
    /** The address of the page behind the drawer. */
    page,
    /** Opens the drawer over this page. */
    pathTo: (type?: string) =>
      `${page}${address.size > 0 ? "&" : "?"}${name}${type ? `=${type}` : ""}`,
  }
}
