import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { SearchIcon, XIcon } from "lucide-react"

import { ResetFilters } from "@/components/empty-state"
import { SettingsHeader } from "@/components/settings-header"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { PersonName } from "@/components/person"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { usersQuery } from "@/lib/api"
import { roleLabels } from "@/lib/labels"
import { badgeTones, statuses } from "@/lib/status"
import { loginStates, roles, type UserEntry } from "../../shared/users"

export function UsersPage() {
  const { data: users, error, refetch } = useQuery(usersQuery)

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <SettingsHeader page="Users" />
        <LoadProblem error={error} retry={refetch} />
      </div>
    )
  }
  return <UserList users={users} />
}

const rolesOf = (user: UserEntry) =>
  user.roles.map((role) => roleLabels[role]).join(", ")

const columns: Column<UserEntry>[] = [
  {
    title: "Name",
    isLink: true,
    cell: ({ name, code }) => <PersonName name={name} code={code} />,
  },
  { title: "ID", from: "medium", cell: ({ code }) => code },
  { title: "Email", from: "large", cell: ({ email }) => email },
  { title: "Roles", cell: rolesOf },
  { title: "Login", cell: ({ login }) => <StatusBadge status={login} /> },
]

function UserList({ users: loaded }: { users: UserEntry[] | undefined }) {
  const users = loaded ?? []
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
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Users"
        about={
          <ListCount
            count={loaded && shown.length}
            one="person"
            many="people"
          />
        }
      />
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
      <DataTable
        label="Users"
        columns={columns}
        rows={loaded && shown}
        keyOf={({ id }) => id}
        linkTo={({ id }) => `/users/${id}`}
        card={(user) => (
          <PersonItem
            name={user.name}
            code={user.code}
            to={`/users/${user.id}`}
            description={[user.code, rolesOf(user)].filter(Boolean).join(", ")}
            badge={<StatusBadge status={user.login} />}
          />
        )}
        empty={{
          title: "No one matches",
          help: "Try fewer words or reset the filters.",
          action: (
            <ResetFilters
              onReset={() => {
                setSearch("")
                setLogins([])
                setChosenRoles([])
              }}
            />
          ),
        }}
      />
    </div>
  )
}
