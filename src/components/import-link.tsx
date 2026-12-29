import { UploadIcon } from "lucide-react"
import { Link } from "react-router"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Opens the import of a page. It looks the same on every page. */
export function ImportLink({ to }: { to: string }) {
  return (
    <Link to={to} className={cn(buttonVariants({ variant: "outline" }))}>
      <UploadIcon />
      Import
    </Link>
  )
}
