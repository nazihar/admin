import { useLocation } from "react-router"

import { LinkTiles } from "@/components/link-tiles"
import { Modal } from "@/components/modal"
import { useNewRequest } from "@/hooks/use-new-request"
import { usePhoneDrawer } from "@/hooks/use-page-drawer"
import { useTasksPlace } from "@/hooks/use-tasks-place"
import { createItemsFor } from "@/lib/create-items"
import { isWithin } from "@/lib/menu"
import { requestTypesFor } from "@/lib/request-types"
import type { Me } from "../../shared/employees"

/** Everything that someone can make or ask for, behind the plus of a phone. */
export function PhonePlus({ me }: { me: Me }) {
  const { value, page, onClosed } = usePhoneDrawer("create")
  const { pathTo } = useNewRequest()
  const { pathname } = useLocation()
  const { newTask } = useTasksPlace()
  if (value === null) return null

  // On a list of tasks, the new one belongs there, as with its own button.
  const createItems = createItemsFor(me).map((item) =>
    item.to === "/tasks/new" && isWithin(pathname, "/tasks")
      ? { ...item, to: newTask() }
      : item
  )
  return (
    <Modal title="New" parent={page} onClosed={onClosed}>
      {createItems.length > 0 && (
        <LinkTiles label="Create" links={createItems} />
      )}
      {requestTypesFor(me).map(({ label, types }) => (
        <LinkTiles
          key={label}
          label={label}
          links={types.map((type) => ({
            to: type.form === null ? type.page : pathTo(type.id),
            label: type.label,
            icon: type.icon,
          }))}
        />
      ))}
    </Modal>
  )
}
