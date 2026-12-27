import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { PageHeader } from "@/components/page-header"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { equipmentQuery, useIsHr, useManagesEquipment } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { EquipmentDetails } from "../../shared/equipment"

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
        actions={equipment && canManage && <Actions equipment={equipment} />}
        isLoading={!equipment && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : equipment ? (
        <>
          <Details equipment={equipment} />
          <PastHolders equipment={equipment} />
        </>
      ) : (
        <Loading>
          <DetailsSkeleton title="Details" rows={3} />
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

function Actions({
  equipment: { id, status },
}: {
  equipment: EquipmentDetails
}) {
  return (
    <>
      <Link
        to={`/equipment/${id}/edit`}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        Edit
      </Link>
      {status === "available" && (
        <Link
          to={`/equipment/${id}/give`}
          className={cn(buttonVariants(), buttonTones[statuses.given.tone])}
        >
          Give to someone
        </Link>
      )}
      {status === "given" && (
        <Link
          to={`/equipment/${id}/return`}
          className={cn(buttonVariants(), buttonTones[statuses.available.tone])}
        >
          Take back
        </Link>
      )}
    </>
  )
}

function Details({ equipment }: { equipment: EquipmentDetails }) {
  const { tag, serialNumber, note } = equipment
  const rows = [
    ["Sticker number", tag],
    ["Serial number", serialNumber],
    ["Note", note],
  ]

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>Details</CardTitle>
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
