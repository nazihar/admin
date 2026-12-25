import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, SearchIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { FacetedFilter } from "@/components/faceted-filter"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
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
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { equipmentListQuery } from "@/lib/api"
import { findEquipment, type EquipmentFilters } from "@/lib/find-equipment"
import { badgeTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import {
  equipmentStatuses,
  type EquipmentSummary,
} from "../../shared/equipment"

const noFilters: EquipmentFilters = { search: "", types: [], statuses: [] }

/** HR's list of everything that belongs to the company. */
export function EquipmentListPage() {
  const { data: everything, error, refetch } = useQuery(equipmentListQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!everything) return <Skeleton className="h-64" aria-label="Loading" />
  return <EquipmentList everything={everything} />
}

function EquipmentList({ everything }: { everything: EquipmentSummary[] }) {
  const [filters, setFilters] = useState(noFilters)
  const shown = findEquipment(everything, filters)
  const change = (changes: Partial<EquipmentFilters>) =>
    setFilters((current) => ({ ...current, ...changes }))

  // Each count ignores its own filter, so it shows what choosing it would add.
  const ofAnyType = findEquipment(everything, { ...filters, types: [] })
  const withAnyStatus = findEquipment(everything, { ...filters, statuses: [] })

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <InputGroup className="basis-full sm:max-w-xs sm:basis-auto">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search equipment"
              placeholder="Name, number or person"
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
        <div className="flex justify-end">
          <Link to="/equipment/new" className={cn(buttonVariants())}>
            <PlusIcon />
            Add equipment
          </Link>
        </div>
      </div>

      <p role="status" className="text-xs text-muted-foreground">
        {shown.length} {shown.length === 1 ? "item" : "items"}
      </p>

      {shown.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              {everything.length === 0 ? "No equipment yet" : "Nothing matches"}
            </EmptyTitle>
            <EmptyDescription>
              {everything.length === 0
                ? "Add laptops, phones, ID cards and other things that people get."
                : "Try fewer words or reset the filters."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ItemGroup className="gap-2 md:hidden">
            {shown.map((one) => (
              <div key={one.id} role="listitem">
                <Item
                  variant="outline"
                  size="sm"
                  render={<Link to={`/equipment/${one.id}`} />}
                >
                  <ItemContent className="min-w-0">
                    <ItemTitle>{one.name}</ItemTitle>
                    <ItemDescription>
                      {[one.type, one.tag].filter(Boolean).join(", ")}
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
            ))}
          </ItemGroup>

          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Sticker number</TableHead>
                  <TableHead>Who has it</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((one) => (
                  <TableRow key={one.id} className="relative">
                    <TableCell className="font-medium">
                      {/* The link is stretched over the whole row. */}
                      <Link
                        to={`/equipment/${one.id}`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      >
                        {one.name}
                      </Link>
                    </TableCell>
                    <TableCell>{one.type}</TableCell>
                    <TableCell>{one.tag}</TableCell>
                    <TableCell>
                      {one.holder && (
                        <PersonName
                          name={one.holder.fullName}
                          code={one.holder.code}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={one.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </>
  )
}
