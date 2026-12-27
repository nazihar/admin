import { useQuery } from "@tanstack/react-query"

import { HomeListCard } from "@/components/home-card"
import { ExpectedItem } from "@/components/home-items"
import { useIsHr } from "@/lib/api"
import { expectedPeopleQuery } from "@/lib/project-api"

/** For HR: who joins or leaves soon, to start the tasks for it. */
export function ExpectedPeople() {
  const isHr = useIsHr()
  const { data = [] } = useQuery({ ...expectedPeopleQuery, enabled: isHr })
  if (data.length === 0) return null

  return (
    <HomeListCard list="joining" rows={data}>
      {(person) => (
        <ExpectedItem
          key={`${person.kind} ${person.employee.code}`}
          person={person}
        />
      )}
    </HomeListCard>
  )
}
