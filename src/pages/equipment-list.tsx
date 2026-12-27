import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { ResetFilters } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { equipmentListQuery, useManagesEquipment } from "@/lib/api"
import { findEquipment, type EquipmentFilters } from "@/lib/find-equipment"
import { badgeTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  equipmentStatuses,
  type EquipmentSummary,
} from "../../shared/equipment"

const noFilters: EquipmentFilters = { search: "", types: [], statuses: [] }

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
  const [filters, setFilters] = useState(noFilters)
  const shown = findEquipment(everything, filters)
  const change = (changes: Partial<EquipmentFilters>) =>
    setFilters((current) => ({ ...current, ...changes }))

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
          canManage && (
            <Link to="/equipment/new" className={cn(buttonVariants())}>
              <PlusIcon />
              Add equipment
            </Link>
          )
        }
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search equipment"
              placeholder="Name, number, person or place"
              value={filters.search}
              onChange={(event) => change({ search: event.target.value })}
            />
          </InputGroup>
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
              count: withAnyStatus.filter((one) => one.status === status)
                .length,
            }))}
            selected={filters.statuses}
            onChange={(statuses) => change({ statuses })}
          />
          {filters.types.length + filters.statuses.length > 0 && (
            <Button
              variant="ghost"
              onClick={() => change({ types: [], statuses: [] })}
            >
              Reset
              <XIcon />
            </Button>
          )}
        </div>
      </div>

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
                help: "Try fewer words or reset the filters.",
                action: <ResetFilters onReset={() => setFilters(noFilters)} />,
              }
        }
      />
    </>
  )
}
