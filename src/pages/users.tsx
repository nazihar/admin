import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { SearchIcon, XIcon } from "lucide-react"

import { FacetedFilter } from "@/components/faceted-filter"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { usersQuery } from "@/lib/api"
import { roleLabels } from "@/lib/labels"
import { badgeTones, statuses } from "@/lib/status"
import { loginStates, roles, type UserEntry } from "../../shared/users"

export function UsersPage() {
  const { data: users, error, refetch } = useQuery(usersQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!users)
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  return <UserList users={users} />
}

function UserList({ users }: { users: UserEntry[] }) {
  const [search, setSearch] = useState("")
  const [logins, setLogins] = useState<string[]>([])
  const [chosenRoles, setChosenRoles] = useState<string[]>([])

  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = users.filter(
    (user) =>
      words.every((word) =>
        `${user.name} ${user.email} ${user.code ?? ""}`
          .toLowerCase()
          .includes(word)
      ) &&
      (logins.length === 0 || logins.includes(user.login)) &&
      (chosenRoles.length === 0 ||
        user.roles.some((role) => chosenRoles.includes(role)))
  )

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search users"
            placeholder="Name, ID or email"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        <FacetedFilter
          title="Login"
          options={loginStates.map((state) => ({
            value: state,
            label: statuses[state].label,
            badgeClassName: badgeTones[statuses[state].tone],
            count: users.filter(({ login }) => login === state).length,
          }))}
          selected={logins}
          onChange={setLogins}
        />
        <FacetedFilter
          title="Role"
          options={roles.map((role) => ({
            value: role,
            label: roleLabels[role],
            count: users.filter((user) => user.roles.includes(role)).length,
          }))}
          selected={chosenRoles}
          onChange={setChosenRoles}
        />
        {logins.length + chosenRoles.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => {
              setLogins([])
              setChosenRoles([])
            }}
          >
            Reset
            <XIcon />
          </Button>
        )}
      </div>
      <ListCard title="Users" empty="Nobody matches. Try fewer filters.">
        {shown.map((user) => (
          <PersonItem
            key={user.id}
            name={user.name}
            code={user.code}
            to={`/users/${user.id}`}
            description={[
              user.code,
              ...user.roles.map((role) => roleLabels[role]),
            ]
              .filter(Boolean)
              .join(", ")}
            badge={<StatusBadge status={user.login} />}
          />
        ))}
      </ListCard>
    </div>
  )
}
