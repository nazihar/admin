import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { LoadProblem } from "@/components/load-problem"
import { OfficialId } from "@/components/official-ids"
import { PersonAvatar, PersonName } from "@/components/person"
import { RecordBreadcrumb } from "@/components/record-breadcrumb"
import { StatusBadge } from "@/components/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { employeeQuery, useChangeRecord } from "@/lib/api"
import { cn } from "@/lib/utils"
import { formatDate, formatDay } from "@/lib/format"
import { employmentTypeLabels, officialIdLabels } from "@/lib/labels"
import type { Background } from "../../shared/background"
import type { EmployeeRecord, JobEntry } from "../../shared/employees"
import { officialIdFields } from "../../shared/official-ids"
import { officeToday } from "../../shared/today"

type Row = [label: string, value: ReactNode]

const date = (value: string | null) => value && formatDate(value)

function Section({
  title,
  edit,
  children,
}: {
  title: string
  /** Where the button leads, for someone who may change this section. */
  edit?: { to: string; label: string } | false
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {edit && (
          <CardAction>
            <Link
              to={edit.to}
              aria-label={`${edit.label}: ${title}`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              {edit.label}
            </Link>
          </CardAction>
        )}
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

/** From one date to another, when only one of them may be known. */
function period(from: string | null, to: string | null): string | null {
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`
  if (from) return `From ${formatDate(from)}`
  return to && `Until ${formatDate(to)}`
}

function BackgroundDetails({ education, employers }: Background) {
  if (education.length + employers.length === 0) return <NotAdded />

  const lists = [
    {
      title: "Education",
      entries: education.map((entry) => [
        entry.qualification,
        entry.institution,
        entry.year,
      ]),
    },
    {
      title: "Past employers",
      entries: employers.map((entry) => [
        entry.company,
        entry.designation,
        period(entry.startedOn, entry.endedOn),
      ]),
    },
  ]
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      {lists.map(({ title, entries }) => (
        <div key={title} className="min-w-0">
          <h3 className="text-xs text-muted-foreground">{title}</h3>
          {entries.length === 0 && <NotAdded />}
          <ul className="flex flex-col gap-2">
            {entries.map(([name, ...rest], index) => (
              <li key={index} className="break-words">
                {name}
                <div className="text-xs text-muted-foreground">
                  {rest.filter(Boolean).join(", ")}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

const NotAdded = () => (
  <p className="text-sm text-muted-foreground">Not added</p>
)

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
  onCancel,
}: {
  entries: { effectiveFrom: string; content: ReactNode }[]
  /** Given to HR only, who can cancel a change before it starts. */
  onCancel?: (effectiveFrom: string) => void
}) {
  const today = officeToday()

  return (
    <ol className="flex flex-col gap-3 text-sm">
      {entries.map(({ effectiveFrom, content }, index) => (
        <li key={effectiveFrom} className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted-foreground">
              From {formatDate(effectiveFrom)}
            </div>
            {content}
          </div>
          {/* The last entry is from the joining date, so it always stays. */}
          {effectiveFrom > today && index < entries.length - 1 && (
            <>
              <Badge variant="outline">Planned</Badge>
              {onCancel && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Cancel the change planned for ${formatDate(effectiveFrom)}`}
                  onClick={() => onCancel(effectiveFrom)}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </li>
      ))}
    </ol>
  )
}

function Record({ record }: { record: EmployeeRecord }) {
  const { identity, workContact, job, employmentDates, personal } = record
  const contact = record.personalContact
  const status = employmentDates?.current
  const isHr = record.relation === "hr"
  const { mutate, error } = useChangeRecord(identity.code)

  const link = (form: string, label = "Edit") => ({
    to: `/employees/${identity.code}/edit/${form}`,
    label,
  })
  const suggestOrEdit = (section: "personalContact" | "personal") =>
    isHr
      ? link(section)
      : record.relation === "self" && link(section, "Suggest a change")
  const cancel = (kind: "job" | "status") =>
    isHr
      ? (effectiveFrom: string) =>
          mutate({ type: "cancel", kind, effectiveFrom })
      : undefined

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

      <Section title="Work" edit={isHr && link("work")}>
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
        <Section
          title="Personal contact"
          edit={suggestOrEdit("personalContact")}
        >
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
        <Section
          title="Emergency contacts"
          edit={
            (isHr || record.relation === "self") && link("emergency-contacts")
          }
        >
          {record.emergencyContacts.length === 0 ? (
            <NotAdded />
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
        <Section title="Personal details" edit={suggestOrEdit("personal")}>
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

      {record.officialIds && (
        <Section title="Official IDs" edit={isHr && link("official-ids")}>
          <Details
            rows={officialIdFields.map((field) => [
              officialIdLabels[field],
              record.officialIds?.[field] ? (
                <OfficialId code={identity.code} field={field} />
              ) : null,
            ])}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Each time someone shows a number, it is recorded.
          </p>
        </Section>
      )}

      {employmentDates && (
        <Section
          title="Employment dates"
          edit={isHr && link("employmentDates")}
        >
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

      {error && (
        <p role="alert" className="text-sm text-destructive">
          The change wasn't cancelled. Reload the page, then try again.
        </p>
      )}

      {job.history && (
        <Section title="Job history" edit={isHr && link("job", "Change")}>
          <History
            onCancel={cancel("job")}
            entries={job.history.map((entry) => ({
              effectiveFrom: entry.effectiveFrom,
              content: `${entry.designation}, ${entry.department}`,
            }))}
          />
        </Section>
      )}

      {employmentDates && (
        <Section title="Status history" edit={isHr && link("status", "Change")}>
          <History
            onCancel={cancel("status")}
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

      {record.background && (
        <Section title="Background" edit={isHr && link("background")}>
          <BackgroundDetails {...record.background} />
        </Section>
      )}

      {record.customFields && record.customFields.length > 0 && (
        <Section title="More details" edit={isHr && link("more")}>
          <Details
            rows={record.customFields.map(({ name, kind, value }) => [
              name,
              kind === "date" ? date(value) : value,
            ])}
          />
        </Section>
      )}

      {record.consents && (
        <Section
          title="Consent"
          edit={
            isHr &&
            (record.consents.some(({ withdrawnOn }) => !withdrawnOn)
              ? link("withdraw-consent", "Withdraw")
              : link("consent", "Add"))
          }
        >
          {record.consents.length === 0 && <NotAdded />}
          <ul className="flex flex-col gap-3 text-sm">
            {record.consents.map(({ id, givenOn, withdrawnOn, wording }) => (
              <li key={id} className="break-words whitespace-pre-line">
                <div className="text-xs text-muted-foreground">
                  Given on {formatDate(givenOn)}
                  {withdrawnOn && `, withdrawn on ${formatDate(withdrawnOn)}`}
                </div>
                {wording}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {record.hrNotes && (
        <Section title="HR notes" edit={link("note", "Add")}>
          {record.hrNotes.length === 0 && <NotAdded />}
          <ul className="flex flex-col gap-3 text-sm">
            {record.hrNotes.map(({ id, note, author, writtenAt }) => (
              <li key={id} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <PersonName name={author} />
                  <span className="text-xs text-muted-foreground">
                    {formatDay(writtenAt)}
                  </span>
                </div>
                <p className="break-words whitespace-pre-line">{note}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

export function EmployeePage() {
  const { code = "" } = useParams()
  const { data: record, error, refetch } = useQuery(employeeQuery(code))

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <RecordBreadcrumb code={code} />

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
