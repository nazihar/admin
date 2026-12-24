import { useState, type ReactNode } from "react"
import { CheckIcon, XIcon } from "lucide-react"
import { Link, useParams } from "react-router"

import { PersonAvatar, PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { samplePeople } from "@/lib/sample-people"
import { buttonTones, statuses } from "@/lib/status"

function Details({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function SampleRequest({ name }: { name: string }) {
  const [status, setStatus] = useState<"pending" | "approved" | "refused">(
    "pending"
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sample request</CardTitle>
        <CardDescription>Shows how requests will look</CardDescription>
        <CardAction>
          <StatusBadge status={status} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <Details
          rows={[
            ["Asked by", <PersonName name={name} />],
            ["Change", "Primary mobile number"],
            ["Now", "01000 000000"],
            ["Asked for", "01000 000001"],
          ]}
        />
      </CardContent>
      <CardFooter className="justify-end gap-2">
        {status === "pending" ? (
          <>
            <Button
              className={buttonTones[statuses.refused.tone]}
              onClick={() => setStatus("refused")}
            >
              <XIcon />
              Refuse
            </Button>
            <Button
              className={buttonTones[statuses.approved.tone]}
              onClick={() => setStatus("approved")}
            >
              <CheckIcon />
              Approve
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={() => setStatus("pending")}>
            Try again
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

export function EmployeePage() {
  const { id } = useParams()
  const person = samplePeople.find((other) => other.id === id)

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/" />}>Employees</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{person?.id ?? "Not found"}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {person ? (
        <>
          <div className="flex items-center gap-3">
            <PersonAvatar name={person.name} size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="font-medium">{person.name}</h2>
              <p className="text-sm text-muted-foreground">
                {person.designation}
              </p>
            </div>
            <StatusBadge status={person.status} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Work</CardTitle>
            </CardHeader>
            <CardContent>
              <Details
                rows={[
                  ["Employee ID", person.id],
                  ["Company email", person.email],
                  ["Department", person.department],
                  ["Work location", person.location],
                  ["Joining date", person.joined],
                  [
                    "Reporting manager",
                    person.manager ? (
                      <PersonName name={person.manager} />
                    ) : (
                      "None"
                    ),
                  ],
                ]}
              />
            </CardContent>
          </Card>
          <SampleRequest key={person.id} name={person.name} />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No such employee</EmptyTitle>
            <EmptyDescription>Check the ID and try again.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}
