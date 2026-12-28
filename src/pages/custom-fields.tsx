import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { customFieldsQuery } from "@/lib/api"
import { customFieldKindLabels } from "@/lib/labels"
import { cn } from "@/lib/utils"
import type { CustomField } from "../../shared/custom-fields"

const readersOf = ({ employeeCanSee }: CustomField) =>
  employeeCanSee ? "HR and the employee" : "HR only"

const columns: Column<CustomField>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Kind of answer", cell: ({ kind }) => customFieldKindLabels[kind] },
  { title: "Who sees it", cell: readersOf },
  {
    title: "Status",
    cell: ({ active }) => <StatusBadge status={active ? "on" : "off"} />,
  },
]

/** The fields HR added to the employee record. Each row opens one. */
export function CustomFieldsPage() {
  const { data: fields, error, refetch } = useQuery(customFieldsQuery)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Custom fields"
        about="Extra details on every record. Don't use them for ID numbers, salary, bank or health details."
        actions={
          !error && (
            <Link to="/settings/fields/new" className={cn(buttonVariants())}>
              <PlusIcon />
              Add custom field
            </Link>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <DataTable
          label="Fields"
          empty={{
            title: "No custom fields yet",
            action: (
              <Link
                to="/settings/fields/new"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" })
                )}
              >
                Add custom field
              </Link>
            ),
          }}
          columns={columns}
          rows={fields}
          keyOf={({ id }) => id}
          linkTo={({ id }) => `/settings/fields/${id}`}
          card={(field) => (
            <RowCard
              to={`/settings/fields/${field.id}`}
              title={field.name}
              description={`${customFieldKindLabels[field.kind]}, ${readersOf(field)}`}
              badge={<StatusBadge status={field.active ? "on" : "off"} />}
            />
          )}
        />
      )}
    </div>
  )
}
