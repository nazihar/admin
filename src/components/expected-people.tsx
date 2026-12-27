import { useQuery } from "@tanstack/react-query"

import { ListCard } from "@/components/list-card"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { useIsHr } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { expectedPeopleQuery } from "@/lib/project-api"
import { projectKindLabels } from "@/lib/template-words"
import type { ExpectedPerson } from "../../shared/projects"

const startOf = ({ templateId, employee, date }: ExpectedPerson) =>
  `/projects/new?${new URLSearchParams({ template: templateId, person: employee.code, date })}`

/** For HR: who joins or leaves soon, to start the tasks for it. */
export function ExpectedPeople() {
  const isHr = useIsHr()
  const { data = [] } = useQuery({ ...expectedPeopleQuery, enabled: isHr })
  if (data.length === 0) return null

  return (
    <ListCard title="Joining and leaving soon" empty="">
      {data.map((one) => (
        <PersonItem
          key={`${one.kind} ${one.employee.code}`}
          name={one.employee.fullName}
          code={one.employee.code}
          to={startOf(one)}
          description={`${projectKindLabels[one.kind]}, ${formatDate(one.date)}`}
          badge={<StatusBadge status="notStarted" />}
        />
      ))}
    </ListCard>
  )
}
