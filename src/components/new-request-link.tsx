import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { buttonVariants } from "@/components/ui/button"
import { useNewRequest } from "@/hooks/use-new-request"
import { cn } from "@/lib/utils"

/** Opens every kind of request, for the pages that aren't about one kind. */
export function NewRequestLink({ isSmall = false }: { isSmall?: boolean }) {
  const { pathTo } = useNewRequest()

  return (
    <Link
      to={pathTo()}
      className={cn(
        buttonVariants(isSmall ? { variant: "outline", size: "sm" } : {})
      )}
    >
      {!isSmall && <PlusIcon />}
      New request
    </Link>
  )
}
