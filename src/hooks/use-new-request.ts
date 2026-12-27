import { usePageDrawer } from "@/hooks/use-page-drawer"

/** "?new" to choose a type of request, and "?new=leave" for one of them. */
export function useNewRequest() {
  const { value, page, path } = usePageDrawer("new")

  return {
    /** Empty while nothing is chosen, and null while the drawer is closed. */
    chosen: value,
    /** The address of the page behind the drawer. */
    page,
    /** Opens the drawer over this page. */
    pathTo: (type?: string) => (type ? `${path}=${type}` : path),
  }
}
