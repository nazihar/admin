import type { ReactNode } from "react"
import { Link } from "react-router"

import { buttonVariants } from "@/components/ui/button"
import { chosenInDrawer } from "@/hooks/use-page-drawer"
import type { MenuLink } from "@/lib/menu"
import { cn } from "@/lib/utils"

/** Large buttons in two columns, for the drawers of the bar on a phone. */
export const LinkTiles = ({
  label,
  links,
  children,
}: {
  /** Left out for the first group of the menu. */
  label?: string
  links: MenuLink[]
  /** Under the buttons. */
  children?: ReactNode
}) => (
  <div
    role="group"
    aria-label={label ?? "Pages"}
    className="flex flex-col gap-2"
  >
    {label && (
      <h3 className="px-1 text-xs font-medium text-muted-foreground">
        {label}
      </h3>
    )}
    <div className="grid grid-cols-2 gap-2">
      {links.map(({ to, label, icon: Icon }) => (
        <Link
          key={label}
          to={to}
          // Back then leads to the page, not to this drawer.
          replace
          state={chosenInDrawer}
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-auto min-h-12 justify-start gap-2.5 px-3 py-1.5 text-left leading-tight whitespace-normal [&_svg:not([class*='size-'])]:size-5"
          )}
        >
          <Icon />
          <span className="min-w-0 break-words">{label}</span>
        </Link>
      ))}
    </div>
    {children}
  </div>
)
