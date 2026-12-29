import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { DataTable, type Column } from "@/components/data-table"
import { ExportButton } from "@/components/export-button"
import { ImportLink } from "@/components/import-link"
import { ListCount } from "@/components/list-count"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { TableBar } from "@/components/table-bar"
import { buttonVariants } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { useFilters } from "@/hooks/use-filters"
import { choices, text } from "@/lib/address-filters"
import {
  equipmentListQuery,
  exportEquipment,
  useManagesEquipment,
} from "@/lib/api"
import { downloadEquipment } from "@/lib/equipment-file"
import { findEquipment } from "@/lib/find-equipment"
import { badgeTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  equipmentStatuses,
  type EquipmentSummary,
} from "../../shared/equipment"

const rules = {
  search: text("search"),
  types: choices("type"),
  // What the company no longer has shows once someone asks for it.
  statuses: choices("status", {
    known: equipmentStatuses,
    start: equipmentStatuses.filter(
      (status) => status !== "sold" && status !== "retired"
    ),
  }),
}

/** The list of everything that belongs to the company. */
export function EquipmentListPage() {
  const { data: everything, error, refetch } = useQuery(equipmentListQuery)

  if (error) {
    return (
      <>
        <PageHeader page="Equipment" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  return <EquipmentList everything={everything} />
}

const columns: Column<EquipmentSummary>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Type", from: "medium", cell: ({ type }) => type },
  { title: "Sticker number", cell: ({ tag }) => tag },
  {
    title: "Who has it, or where",
    cell: ({ holder, location }) =>
      holder ? (
        <PersonName name={holder.fullName} code={holder.code} />
      ) : (
        location
      ),
  },
  { title: "Status", cell: ({ status }) => <StatusBadge status={status} /> },
]

function EquipmentList({
  everything: loaded,
}: {
  everything: EquipmentSummary[] | undefined
}) {
  const everything = loaded ?? []
  const canManage = useManagesEquipment()
  const { filters, change, reset, isFiltered } = useFilters(rules)
  const shown = findEquipment(everything, filters)

  // Each count ignores its own filter, so it shows what choosing it would add.
  const ofAnyType = findEquipment(everything, { ...filters, types: [] })
  const withAnyStatus = findEquipment(everything, { ...filters, statuses: [] })

  return (
    <>
      <PageHeader
        page="Equipment"
        about={
          <ListCount count={loaded && shown.length} one="item" many="items" />
        }
        actions={
          <>
            {canManage && <ImportLink to="/equipment/import" />}
            <ExportButton
              disabled={shown.length === 0}
              save={async () =>
                downloadEquipment(
                  await exportEquipment(shown.map(({ id }) => id))
                )
              }
            />
            {canManage && (
              <Link to="/equipment/new" className={cn(buttonVariants())}>
                <PlusIcon />
                Add equipment
              </Link>
            )}
          </>
        }
      />
      <TableBar
        search={{
          label: "Search equipment",
          placeholder: "Name, number, person or place",
          value: filters.search,
          onChange: (search) => change({ search }),
        }}
        isFiltered={isFiltered}
        onReset={reset}
      >
        <FacetedFilter
          title="Type"
          options={[...new Set(everything.map(({ type }) => type))].map(
            (type) => ({
              value: type,
              label: type,
              count: ofAnyType.filter((one) => one.type === type).length,
            })
          )}
          selected={filters.types}
          onChange={(types) => change({ types })}
        />
        <FacetedFilter
          title="Status"
          options={equipmentStatuses.map((status) => ({
            value: status,
            label: statuses[status].label,
            badgeClassName: badgeTones[statuses[status].tone],
            count: withAnyStatus.filter((one) => one.status === status).length,
          }))}
          selected={filters.statuses}
          onChange={(statuses) => change({ statuses })}
        />
      </TableBar>

      <DataTable
        label="Equipment"
        columns={columns}
        rows={loaded && shown}
        keyOf={({ id }) => id}
        linkTo={({ id }) => `/equipment/${id}`}
        card={(one) => (
          <div role="listitem">
            <Item
              variant="outline"
              size="sm"
              render={<Link to={`/equipment/${one.id}`} />}
            >
              <ItemContent className="min-w-0">
                <ItemTitle>{one.name}</ItemTitle>
                <ItemDescription>
                  {[one.type, one.tag, !one.holder && one.location]
                    .filter(Boolean)
                    .join(", ")}
                </ItemDescription>
                {one.holder && (
                  <div className="text-sm text-muted-foreground">
                    <PersonName
                      name={one.holder.fullName}
                      code={one.holder.code}
                    />
                  </div>
                )}
              </ItemContent>
              <ItemActions>
                <StatusBadge status={one.status} />
              </ItemActions>
            </Item>
          </div>
        )}
        empty={
          everything.length === 0
            ? {
                title: "No equipment yet",
                help: "Add laptops, phones, ID cards and other things that belong to the company.",
                action: canManage && (
                  <Link
                    to="/equipment/new"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" })
                    )}
                  >
                    Add equipment
                  </Link>
                ),
              }
            : {
                title: "Nothing matches",
                help:
                  filters.statuses.length > 0
                    ? "What was sold or is not in use shows once you choose it under Status."
                    : "Try fewer words or reset the filters.",
                action: <ResetFilters onReset={reset} />,
              }
        }
      />
    </>
  )
}
