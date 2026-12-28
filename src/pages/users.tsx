import { useQuery } from "@tanstack/react-query"

import { ResetFilters } from "@/components/empty-state"
import { SettingsHeader } from "@/components/settings-header"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { PersonName } from "@/components/person"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { useFilters } from "@/hooks/use-filters"
import { allows, choices, hasWords, text } from "@/lib/address-filters"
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

const rules = {
  search: text("search"),
  roles: choices("role", { known: roles }),
  logins: choices("login", { known: loginStates }),
}

function UserList({ users: loaded }: { users: UserEntry[] | undefined }) {
  const users = loaded ?? []
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const found = ({ search, roles, logins }: typeof filters) =>
    users.filter(
      (user) =>
        hasWords(search, user.name, user.email, user.code) &&
        allows(logins, user.login) &&
        (roles.length === 0 || user.roles.some((role) => roles.includes(role)))
    )
  const shown = found(filters)
  // Each count ignores its own filter, so it shows what choosing it would add.
  const withAnyRole = found({ ...filters, roles: [] })
  const withAnyLogin = found({ ...filters, logins: [] })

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
      <TableBar
        search={{
          label: "Search users",
          placeholder: "Name, ID or email",
          value: filters.search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isFiltered}
        onReset={reset}
      >
        <FacetedFilter
          title="Role"
          options={roles.map((role) => ({
            value: role,
            label: roleLabels[role],
            count: withAnyRole.filter((user) => user.roles.includes(role))
              .length,
          }))}
          selected={filters.roles}
          onChange={(roles) => change({ roles })}
        />
        <FacetedFilter
          title="Login"
          options={loginStates.map((state) => ({
            value: state,
            label: statuses[state].label,
            badgeClassName: badgeTones[statuses[state].tone],
            count: withAnyLogin.filter(({ login }) => login === state).length,
          }))}
          selected={filters.logins}
          onChange={(logins) => change({ logins })}
        />
      </TableBar>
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
          action: <ResetFilters onReset={reset} />,
        }}
      />
    </div>
  )
}
