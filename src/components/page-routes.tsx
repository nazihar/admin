import type { ReactNode } from "react"
import {
  createRoutesFromElements,
  matchRoutes,
  useLocation,
  useRoutes,
} from "react-router"

import { usePageScroll } from "@/hooks/use-page-scroll"

/** Like `Routes`, and each page starts at the top. */
export function PageRoutes({ children }: { children: ReactNode }) {
  const routes = createRoutesFromElements(children)
  // The outermost address is the page. What lies in it only opens over it.
  const page = matchRoutes(routes, useLocation())?.find(
    ({ route }) => route.path
  )?.pathname
  usePageScroll(page)

  return useRoutes(routes)
}
