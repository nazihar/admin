import { Breadcrumbs } from "@/components/breadcrumbs"

const parts = {
  leave: "Leave",
  attendance: "Attendance",
  checklists: "Joining and leaving",
  letters: "Letters",
}

/** The way back to the settings, through the part it belongs to. */
export function SettingsBreadcrumb({
  page,
  parent,
}: {
  page: string
  parent?: keyof typeof parts
}) {
  return (
    <Breadcrumbs
      parents={[
        { to: "/settings", label: "Settings" },
        ...(parent
          ? [{ to: `/settings/${parent}`, label: parts[parent] }]
          : []),
      ]}
      page={page}
    />
  )
}
