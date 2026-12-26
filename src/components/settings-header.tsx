import { PageHeader, type PageHeaderProps } from "@/components/page-header"

const parts = {
  leave: "Leave",
  attendance: "Attendance",
  checklists: "Joining and leaving",
  letters: "Letters",
}

/** The top of a page in the settings, with the way back through its part. */
export function SettingsHeader({
  parent,
  ...header
}: Omit<PageHeaderProps, "parents"> & { parent?: keyof typeof parts }) {
  return (
    <PageHeader
      parents={[
        { to: "/settings", label: "Settings" },
        ...(parent
          ? [{ to: `/settings/${parent}`, label: parts[parent] }]
          : []),
      ]}
      {...header}
    />
  )
}
