import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { Breadcrumbs } from "@/components/breadcrumbs"
import { DetailsSkeleton, ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { equipmentQuery } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { EquipmentDetails } from "../../shared/equipment"

export function EquipmentPage() {
  const { id = "" } = useParams()
  const { data: equipment, error, refetch } = useQuery(equipmentQuery(id))

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs
        parents={[{ to: "/equipment", label: "Equipment" }]}
        page={equipment?.name ?? "Details"}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : equipment ? (
        <CardColumns>
          <Details equipment={equipment} />
          <ListCard title="Who had it" empty="Nobody has had it yet.">
            {equipment.history.map(
              ({ id, person, givenOn, returnedOn, note }) => (
                <PersonItem
                  key={id}
                  name={person.fullName}
                  code={person.code}
                  to={`/employees/${person.code}`}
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
            )}
          </ListCard>
        </CardColumns>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          <DetailsSkeleton rows={3} />
          <ListSkeleton title="Who had it" withAvatar />
        </Loading>
      )}
    </div>
  )
}

function Details({ equipment }: { equipment: EquipmentDetails }) {
  const { id, name, type, tag, serialNumber, note, status } = equipment
  const rows = [
    ["Sticker number", tag],
    ["Serial number", serialNumber],
    ["Note", note],
  ]

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{name}</CardTitle>
        <CardDescription>{type}</CardDescription>
        <CardAction>
          <StatusBadge status={status} />
        </CardAction>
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
      <CardFooter className="flex-wrap justify-end gap-2">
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
            className={cn(
              buttonVariants(),
              buttonTones[statuses.available.tone]
            )}
          >
            Take back
          </Link>
        )}
      </CardFooter>
    </Card>
  )
}
