import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { formatDate } from "@/lib/format"
import { recordDetailLabels } from "@/lib/labels"
import { projectKindLabels } from "@/lib/template-words"
import type { Home, RecordDetail, UpcomingDate } from "../../shared/home"
import type { ExpectedPerson } from "../../shared/projects"
import { officeToday } from "../../shared/today"

const upcomingLabels: Record<UpcomingDate["kind"], string> = {
  probation_ends: "Probation ends",
  contract_ends: "Contract ends",
  joins: "Joins",
  job_change: "Job change",
  status_change: "Status change",
}

export function UpcomingItem({ entry }: { entry: UpcomingDate }) {
  const { kind, date, employee } = entry
  const isPast = date < officeToday()

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/employees/${employee.code}`}
      description={`${upcomingLabels[kind]}, ${formatDate(date)}`}
      badge={
        kind === "status_change" ? (
          <StatusBadge status={entry.status} />
        ) : (
          isPast && <StatusBadge status="passed" />
        )
      }
    />
  )
}

export function MissingDetails({ missing }: { missing: RecordDetail[] }) {
  return missing.map((detail) => recordDetailLabels[detail]).join(", ")
}

export function IncompleteItem({
  record: { employee, missing },
}: {
  record: NonNullable<Home["incomplete"]>[number]
}) {
  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={`/employees/${employee.code}`}
      description={<MissingDetails missing={missing} />}
    />
  )
}

const startOf = ({ templateId, employee, date }: ExpectedPerson) =>
  `/projects/new?${new URLSearchParams({ template: templateId, person: employee.code, date })}`

/** Someone who joins or leaves soon. It starts the tasks for it. */
export function ExpectedItem({ person }: { person: ExpectedPerson }) {
  const { kind, employee, date } = person

  return (
    <PersonItem
      name={employee.fullName}
      code={employee.code}
      to={startOf(person)}
      description={`${projectKindLabels[kind]}, ${formatDate(date)}`}
      badge={<StatusBadge status="notStarted" />}
    />
  )
}
