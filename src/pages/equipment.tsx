import { useQuery } from "@tanstack/react-query"
import {
  CheckIcon,
  PencilIcon,
  PlusIcon,
  Undo2Icon,
  UserPlusIcon,
  WrenchIcon,
} from "lucide-react"
import { Link, useParams } from "react-router"

import { AttachedFilesCard } from "@/components/attached-files-card"
import { CardColumns } from "@/components/card-columns"
import { PageHeader } from "@/components/page-header"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { RowCard } from "@/components/row-card"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { equipmentQuery, useIsHr, useManagesEquipment } from "@/lib/api"
import { formatDate, formatTaka } from "@/lib/format"
import { buttonTones, statuses, type Status } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { EquipmentDetails, Repair } from "../../shared/equipment"
import { officeToday } from "../../shared/today"

export function EquipmentPage() {
  const { id = "" } = useParams()
  const { data: equipment, error, refetch } = useQuery(equipmentQuery(id))
  const canManage = useManagesEquipment()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: "/equipment", label: "Equipment" }]}
        page={equipment?.name ?? "Details"}
        about={equipment?.type}
        badge={equipment && <StatusBadge status={equipment.status} />}
        kind="Equipment"
        actions={
          equipment &&
          canManage && (
            <Link
              to={`/equipment/${equipment.id}/edit`}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <PencilIcon />
              Edit
            </Link>
          )
        }
        main={
          equipment &&
          canManage &&
          hasSteps(equipment) && <Steps equipment={equipment} />
        }
        isLoading={!equipment && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : equipment ? (
        <>
          <Details equipment={equipment} />
          <AttachedFilesCard place="equipment" id={equipment.id} />
          <Repairs equipment={equipment} />
          <PastHolders equipment={equipment} />
        </>
      ) : (
        <Loading>
          <CardColumns>
            <DetailsSkeleton title="Details" />
            <DetailsSkeleton title="Purchase and warranty" />
          </CardColumns>
          <Repairs equipment={undefined} />
          <PastHolders equipment={undefined} />
        </Loading>
      )}
    </div>
  )
}

type Holding = EquipmentDetails["history"][number]

const holdingColumns: Column<Holding>[] = [
  {
    title: "Employee",
    isLink: true,
    cell: ({ person }) => (
      <PersonName name={person.fullName} code={person.code} />
    ),
  },
  { title: "From", cell: ({ givenOn }) => formatDate(givenOn) },
  {
    title: "Until",
    cell: ({ returnedOn }) => (returnedOn ? formatDate(returnedOn) : "Now"),
  },
  { title: "Note", isLong: true, cell: ({ note }) => note },
]

function PastHolders({
  equipment,
}: {
  equipment: EquipmentDetails | undefined
}) {
  const isHr = useIsHr()
  const canManage = useManagesEquipment()
  const pathOf = ({ person, hasLeft }: Holding) =>
    hasLeft && !isHr ? null : `/employees/${person.code}`

  return (
    <TableSection
      title="Who had it"
      empty="Nobody has had it yet"
      columns={holdingColumns}
      emptyAction={
        canManage &&
        equipment?.status === "available" && (
          <Link
            to={`/equipment/${equipment.id}/give`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Give to someone
          </Link>
        )
      }
      rows={equipment?.history}
      keyOf={({ id }) => id}
      linkTo={pathOf}
      card={(holding) => {
        const { person, givenOn, returnedOn, note } = holding
        return (
          <PersonItem
            name={person.fullName}
            code={person.code}
            to={pathOf(holding)}
            description={
              <>
                {returnedOn
                  ? `${formatDate(givenOn)} to ${formatDate(returnedOn)}`
                  : `Since ${formatDate(givenOn)}`}
                {note && (
                  <>
                    <br />
                    {note}
                  </>
                )}
              </>
            }
          />
        )
      }}
    />
  )
}

/** Whether anything can be done with it now, besides editing. */
const hasSteps = ({ status, state, holder, repairs }: EquipmentDetails) =>
  state === "in_use" ||
  status === "available" ||
  holder !== null ||
  repairs.some(({ endedOn }) => endedOn === null)

function Steps({ equipment }: { equipment: EquipmentDetails }) {
  const { id, status, state, holder, repairs } = equipment
  const openRepair = repairs.find(({ endedOn }) => endedOn === null)

  return (
    <>
      {openRepair ? (
        <Link
          to={`/equipment/${id}/repairs/${openRepair.id}`}
          className={cn(buttonVariants(), buttonTones[statuses.repaired.tone])}
        >
          <CheckIcon />
          Finish repair
        </Link>
      ) : (
        state === "in_use" && (
          <Link
            to={`/equipment/${id}/repairs/new`}
            className={cn(buttonVariants(), buttonTones[statuses.repair.tone])}
          >
            <WrenchIcon />
            Send to repair
          </Link>
        )
      )}
      {status === "available" && (
        <Link
          to={`/equipment/${id}/give`}
          className={cn(buttonVariants(), buttonTones[statuses.given.tone])}
        >
          <UserPlusIcon />
          Give to someone
        </Link>
      )}
      {holder && (
        <Link
          to={`/equipment/${id}/return`}
          className={cn(buttonVariants(), buttonTones[statuses.available.tone])}
        >
          <Undo2Icon />
          Take back
        </Link>
      )}
    </>
  )
}

const repairStatus = ({ endedOn }: Repair): Status =>
  endedOn ? "repaired" : "repair"

const repairDates = ({ startedOn, endedOn }: Repair) =>
  endedOn
    ? `${formatDate(startedOn)} to ${formatDate(endedOn)}`
    : `Since ${formatDate(startedOn)}`

const repairColumns: Column<Repair>[] = [
  { title: "Problem", isLink: true, cell: ({ problem }) => problem },
  { title: "Dates", isShort: true, cell: repairDates },
  { title: "Repaired by", from: "large", cell: ({ repairer }) => repairer },
  {
    title: "What was done",
    from: "medium",
    isLong: true,
    cell: ({ work }) => work,
  },
  {
    title: "Cost",
    isNumber: true,
    cell: ({ cost }) => cost !== null && formatTaka(cost),
  },
  {
    title: "Status",
    cell: (repair) => <StatusBadge status={repairStatus(repair)} />,
  },
]

function Repairs({ equipment }: { equipment: EquipmentDetails | undefined }) {
  const canManage = useManagesEquipment()
  const { id, repairs } = equipment ?? {}
  const total = (repairs ?? []).reduce((sum, { cost }) => sum + (cost ?? 0), 0)
  const pathOf = (repair: Repair) =>
    canManage ? `/equipment/${id}/repairs/${repair.id}` : null

  return (
    <TableSection
      title="Repairs"
      description={total > 0 && `${formatTaka(total)} in total`}
      empty="No repairs yet"
      columns={repairColumns}
      action={
        canManage &&
        id &&
        repairs && (
          <Link
            to={`/equipment/${id}/repairs/new`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <PlusIcon />
            Add repair
          </Link>
        )
      }
      rows={repairs}
      keyOf={({ id }) => id}
      linkTo={pathOf}
      card={(repair) => (
        <RowCard
          to={pathOf(repair)}
          title={repair.problem}
          description={
            <>
              {repairDates(repair)}
              {[
                repair.work,
                repair.repairer,
                repair.cost !== null && formatTaka(repair.cost),
              ]
                .filter((line) => typeof line === "string")
                .map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
            </>
          }
          badge={<StatusBadge status={repairStatus(repair)} />}
        />
      )}
    />
  )
}

function Details({ equipment }: { equipment: EquipmentDetails }) {
  const { tag, serialNumber, location, note } = equipment
  const { purchasedOn, price, supplier, warrantyEndsOn } = equipment
  const hasEnded = warrantyEndsOn !== null && warrantyEndsOn < officeToday()

  return (
    <CardColumns>
      <DetailsCard
        title="Details"
        rows={[
          ["Sticker number", tag],
          ["Serial number", serialNumber],
          ["Location", location],
          ["Note", note],
        ]}
      />
      <DetailsCard
        title="Purchase and warranty"
        rows={[
          ["Bought on", purchasedOn && formatDate(purchasedOn)],
          ["Price", price === null ? null : formatTaka(price)],
          ["Supplier", supplier],
          [
            hasEnded ? "Warranty ended on" : "Warranty until",
            warrantyEndsOn && formatDate(warrantyEndsOn),
          ],
        ]}
      />
    </CardColumns>
  )
}

function DetailsCard({
  title,
  rows,
}: {
  title: string
  rows: [label: string, value: string | null][]
}) {
  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words whitespace-pre-line">
                {value ?? (
                  <span className="text-muted-foreground">Not added</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
