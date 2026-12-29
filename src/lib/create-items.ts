import {
  FileSignatureIcon,
  LaptopIcon,
  MegaphoneIcon,
  SquareCheckBigIcon,
  UserPlusIcon,
  type LucideIcon,
} from "lucide-react"

import type { Me } from "../../shared/employees"

type CreateItem = { to: string; label: string; icon: LucideIcon }

/**
 * What the plus in the top bar offers above the requests: only what people
 * make often. The rest has a button on its own page.
 */
export function createItemsFor({
  roles,
  employee,
}: Pick<Me, "roles" | "employee">): CreateItem[] {
  return [
    ...(employee
      ? [
          { to: "/tasks/new", label: "New task", icon: SquareCheckBigIcon },
          { to: "/memos/start", label: "New memo", icon: FileSignatureIcon },
        ]
      : []),
    ...(roles.includes("hr")
      ? [
          { to: "/employees/new", label: "Add employee", icon: UserPlusIcon },
          { to: "/notices/new", label: "New notice", icon: MegaphoneIcon },
        ]
      : []),
    // HR can add it too, on the Equipment page, but it is IT's work.
    ...(roles.includes("it")
      ? [{ to: "/equipment/new", label: "Add equipment", icon: LaptopIcon }]
      : []),
  ]
}
