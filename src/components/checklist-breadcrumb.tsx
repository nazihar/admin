import { Breadcrumbs } from "@/components/breadcrumbs"

/** The way back to all checklists, through the one it belongs to. */
export function ChecklistBreadcrumb({
  page,
  checklist,
}: {
  page: string
  checklist?: { id: string; name: string }
}) {
  return (
    <Breadcrumbs
      parents={[
        { to: "/checklists", label: "Checklists" },
        ...(checklist
          ? [{ to: `/checklists/${checklist.id}`, label: checklist.name }]
          : []),
      ]}
      page={page}
    />
  )
}
