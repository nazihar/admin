import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { LoadProblem } from "@/components/load-problem"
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { employeeQuery, useIsHr } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { employmentTypeLabels } from "@/lib/labels"
import type { EmployeeRecord, JobEntry } from "../../shared/employees"

type Row = [label: string, value: ReactNode]

const date = (value: string | null) => value && formatDate(value)

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Details({ rows }: { rows: Row[] }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="break-words">
            {value ?? <span className="text-muted-foreground">Not added</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function jobRows(job: JobEntry): Row[] {
  const rows: Row[] = [
    ["Department", job.department],
    ["Designation", job.designation],
    ["Work location", job.location],
    [
      "Reporting manager",
      job.manager && (
        <Link to={`/employees/${job.manager.code}`} className="hover:underline">
          <PersonName name={job.manager.fullName} />
        </Link>
      ),
    ],
  ]
  if (job.employmentType) {
    rows.push(["Employment type", employmentTypeLabels[job.employmentType]])
  }
  return rows
}

function History({
  entries,
}: {
  entries: { effectiveFrom: string; content: ReactNode }[]
}) {
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {entries.map(({ effectiveFrom, content }) => (
        <li key={effectiveFrom} className="min-w-0">
          <div className="text-xs text-muted-foreground">
            From {formatDate(effectiveFrom)}
          </div>
          {content}
        </li>
      ))}
    </ol>
  )
}

function Record({ record }: { record: EmployeeRecord }) {
  const { identity, workContact, job, employmentDates, personal } = record
  const contact = record.personalContact
  const status = employmentDates?.current

  return (
    <>
      <div className="flex items-center gap-3">
        <PersonAvatar name={identity.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="font-medium break-words">{identity.fullName}</h2>
          <p className="text-sm text-muted-foreground">
            {job.current?.designation}
          </p>
        </div>
        {status && <StatusBadge status={status.status} />}
      </div>

      <Section title="Work">
        <Details
          rows={[
            ["Employee ID", identity.code],
            ["Name in Bangla", identity.nameBangla],
            ["Company email", workContact.companyEmail],
            ["Work phone", workContact.workPhone],
            ["Joining date", formatDate(job.joiningDate)],
            ...(job.current ? jobRows(job.current) : []),
          ]}
        />
      </Section>

      {contact && (
        <Section title="Personal contact">
          <Details
            rows={[
              ["Primary mobile", contact.primaryMobile],
              ["Second mobile", contact.secondMobile],
              ["Personal email", contact.personalEmail],
              ["Present address", contact.presentAddress],
              ["Permanent address", contact.permanentAddress],
            ]}
          />
        </Section>
      )}

      {record.emergencyContacts && (
        <Section title="Emergency contacts">
          {record.emergencyContacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not added</p>
          ) : (
            <Details
              rows={record.emergencyContacts.map((person) => [
                `${person.name}, ${person.relationship}`,
                person.phone,
              ])}
            />
          )}
        </Section>
      )}

      {personal && (
        <Section title="Personal details">
          <Details
            rows={[
              ["Date of birth", date(personal.dateOfBirth)],
              ["Gender", personal.gender],
              ["Marital status", personal.maritalStatus],
              ["Spouse's name", personal.spouseName],
              ["Father's name", personal.fatherName],
              ["Mother's name", personal.motherName],
              ["Blood group", personal.bloodGroup],
              ["Religion", personal.religion],
            ]}
          />
        </Section>
      )}

      {employmentDates && (
        <Section title="Employment dates">
          <Details
            rows={[
              ["Probation ends", date(employmentDates.probationEnd)],
              ["Confirmation date", date(employmentDates.confirmationDate)],
              ["Contract ends", date(employmentDates.contractEnd)],
              [
                "Notice period",
                employmentDates.noticePeriodDays === null
                  ? null
                  : `${employmentDates.noticePeriodDays} days`,
              ],
            ]}
          />
        </Section>
      )}

      {job.history && (
        <Section title="Job history">
          <History
            entries={job.history.map((entry) => ({
              effectiveFrom: entry.effectiveFrom,
              content: `${entry.designation}, ${entry.department}`,
            }))}
          />
        </Section>
      )}

      {employmentDates && (
        <Section title="Status history">
          <History
            entries={employmentDates.history.map((entry) => ({
              effectiveFrom: entry.effectiveFrom,
              content: (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <StatusBadge status={entry.status} />
                  {entry.leavingReason}
                </div>
              ),
            }))}
          />
        </Section>
      )}
    </>
  )
}

export function EmployeePage() {
  const { code = "" } = useParams()
  const isHr = useIsHr()
  const { data: record, error, refetch } = useQuery(employeeQuery(code))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to="/" />}>
              {isHr ? "Employees" : "Directory"}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{code}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : record ? (
        <Record record={record} />
      ) : (
        <Skeleton className="h-64" aria-label="Loading" />
      )}
    </div>
  )
}
