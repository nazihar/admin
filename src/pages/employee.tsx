import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { CameraIcon, CalendarDaysIcon, ClockIcon } from "lucide-react"
import {
  Link,
  useMatch,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"

import { PageTabs } from "@/components/page-tabs"
import { RowList } from "@/components/row-list"
import { EmptyState } from "@/components/empty-state"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { BackgroundList } from "@/components/background-lists"
import { DocumentItems } from "@/components/document-items"
import { EquipmentItems } from "@/components/equipment-items"
import { History, type CancelChange } from "@/components/history"
import { LoadProblem } from "@/components/load-problem"
import { OfficialId } from "@/components/official-ids"
import { PersonName } from "@/components/person"
import { RecordHeader } from "@/components/record-header"
import { StatusBadge } from "@/components/status-badge"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import {
  employeeQuery,
  useChangeRecord,
  useDeleteRecord,
  useSeesEquipment,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { formatDate, formatDay } from "@/lib/format"
import { employmentTypeLabels, officialIdLabels } from "@/lib/labels"
import { recordTabs, tabOf, type RecordTab } from "@/lib/record-tabs"
import { canEdit, type Section as AccessSection } from "../../shared/access"
import type { Background } from "../../shared/background"
import type { SuggestSection } from "../../shared/suggestions"
import type { EmployeeRecord, JobEntry } from "../../shared/employees"
import { officialIdFields } from "../../shared/official-ids"

type Row = [label: string, value: ReactNode]

const date = (value: string | null) => value && formatDate(value)

function Section({
  title,
  edit,
  empty,
  children,
}: {
  title: string
  /** Where the button leads, for someone who may change this section. */
  edit?: { to: string; label: string } | false
  /** What to say when the section has nothing to show. */
  empty?: string | false
  children: ReactNode
}) {
  const button = edit && (
    <Link
      to={edit.to}
      aria-label={`${edit.label}: ${title}`}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      {edit.label}
    </Link>
  )

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {button && !empty && <CardAction>{button}</CardAction>}
      </CardHeader>
      <CardContent>
        {empty ? <EmptyState title={empty} action={button} /> : children}
      </CardContent>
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
function BackgroundDetails({ education, employers }: Background) {
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2">
      {[
        { title: "Education", entries: education },
        { title: "Past employers", entries: employers },
      ].map(({ title, entries }) => (
        <div key={title} className="min-w-0">
          <h3 className="text-xs text-muted-foreground">{title}</h3>
          <BackgroundList entries={entries} />
        </div>
      ))}
    </div>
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
          <PersonName name={job.manager.fullName} code={job.manager.code} />
        </Link>
      ),
    ],
  ]
  if (job.employmentType) {
    rows.push(["Employment type", employmentTypeLabels[job.employmentType]])
  }
  return rows
}

function Record({ record }: { record: EmployeeRecord }) {
  const { identity, workContact, job, employmentDates, personal } = record
  const contact = record.personalContact
  const status = employmentDates?.current
  const isHr = record.relation === "hr"
  const { mutate, error, isPending, reset } = useChangeRecord(identity.code)
  const canOpenEquipment = useSeesEquipment()

  const link = (form: string, label = "Edit") => ({
    to: `/employees/${identity.code}/edit/${form}`,
    label,
  })
  const mayEdit = (section: AccessSection) => canEdit(record.relation, section)
  const suggestOrEdit = (section: SuggestSection) =>
    isHr
      ? link(section)
      : record.relation === "self" && link(section, "Suggest a change")
  const cancel = (kind: "job" | "status"): CancelChange | undefined =>
    isHr
      ? {
          run: (effectiveFrom, onSuccess) =>
            mutate({ type: "cancel", kind, effectiveFrom }, { onSuccess }),
          error,
          isPending,
          reset,
        }
      : undefined

  const contents: Record<RecordTab, ReactNode> = {
    profile: (
      <>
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
            edit={mayEdit("personalContact") && link("personalContact")}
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
            edit={mayEdit("emergencyContacts") && link("emergency-contacts")}
            empty={
              record.emergencyContacts.length === 0 &&
              "No emergency contacts yet"
            }
          >
            <Details
              rows={record.emergencyContacts.map((person) => [
                `${person.name}, ${person.relationship}`,
                person.phone,
              ])}
            />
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

        {record.background && (
          <Section
            title="Background"
            edit={suggestOrEdit("background")}
            empty={
              record.background.education.length +
                record.background.employers.length ===
                0 && "No education or past employers yet"
            }
          >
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
      </>
    ),
    job: (
      <>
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

        {job.history && (
          <Section title="Job history" edit={isHr && link("job", "Change")}>
            <History
              cancel={cancel("job")}
              entries={job.history.map((entry) => ({
                effectiveFrom: entry.effectiveFrom,
                content: `${entry.designation}, ${entry.department}`,
              }))}
            />
          </Section>
        )}

        {employmentDates && (
          <Section
            title="Status history"
            edit={isHr && link("status", "Change")}
          >
            <History
              cancel={cancel("status")}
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

        {record.equipment && (
          <Section
            title="Company equipment"
            empty={record.equipment.length === 0 && "Nothing given out"}
          >
            <EquipmentItems
              equipment={record.equipment}
              canOpen={canOpenEquipment}
            />
          </Section>
        )}

        {record.attendanceSetup && (
          <Section title="Attendance setup" edit={link("attendance")}>
            <Details
              rows={[
                ["Device number", record.attendanceSetup.deviceNumber],
                ...(record.attendanceSetup.deviceUse.length > 0
                  ? [
                      [
                        "Attendance device",
                        record.attendanceSetup.deviceUse
                          .map(
                            ({ usesDevice, effectiveFrom }) =>
                              `${usesDevice ? "Uses it" : "Doesn't use it"} from ${formatDate(effectiveFrom)}`
                          )
                          .join(", "),
                      ] as Row,
                    ]
                  : []),
                ...(record.attendanceSetup.shifts.length === 0
                  ? [["Shift", record.attendanceSetup.usualShift] as Row]
                  : []),
              ]}
            />
            {record.attendanceSetup.shifts.length > 0 && (
              <div className="mt-3">
                <h3 className="mb-1 text-xs text-muted-foreground">Shifts</h3>
                <History
                  entries={record.attendanceSetup.shifts.map(
                    ({ effectiveFrom, name }) => ({
                      effectiveFrom,
                      content: name,
                    })
                  )}
                />
              </div>
            )}
          </Section>
        )}
        {record.canDelete && <DeleteRecord record={record} />}
      </>
    ),
    documents: (
      <>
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

        {record.documents && (
          <Section
            title="Files"
            edit={
              (isHr || record.relation === "self") &&
              link("document", isHr ? "Add" : "Send to HR")
            }
            empty={record.documents.length === 0 && "No files yet"}
          >
            <DocumentItems code={identity.code} documents={record.documents} />
            <p className="mt-3 text-xs text-muted-foreground">
              Each time someone opens a file, it is recorded.
            </p>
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
            empty={record.consents.length === 0 && "No consent yet"}
          >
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

        {record.letters && (
          <Section
            title="Letters"
            edit={{
              to: `/employees/${identity.code}/letters/new`,
              label: "Write",
            }}
            empty={record.letters.length === 0 && "No letters yet"}
          >
            <RowList>
              {record.letters.map(({ id, title, writtenAt }) => (
                <div role="listitem" key={id}>
                  <Item
                    variant="outline"
                    size="sm"
                    render={<Link to={`/letters/${id}`} />}
                  >
                    <ItemContent className="min-w-0">
                      <ItemTitle>{title}</ItemTitle>
                      <ItemDescription>{formatDay(writtenAt)}</ItemDescription>
                    </ItemContent>
                  </Item>
                </div>
              ))}
            </RowList>
          </Section>
        )}
      </>
    ),
    notes: record.hrNotes && (
      <Section
        title="HR notes"
        edit={link("note", "Add")}
        empty={record.hrNotes.length === 0 && "No notes yet"}
      >
        <ul className="flex flex-col gap-3 text-sm">
          {record.hrNotes.map(({ id, note, author, writtenAt }) => (
            <li key={id} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <PersonName {...author} />
                <span className="text-xs text-muted-foreground">
                  {formatDay(writtenAt)}
                </span>
              </div>
              <p className="break-words whitespace-pre-line">{note}</p>
            </li>
          ))}
        </ul>
      </Section>
    ),
  }
  const tabs = (Object.keys(recordTabs) as RecordTab[]).filter(
    (name) =>
      ({
        profile: true,
        job: employmentDates,
        documents: record.officialIds,
        notes: record.hrNotes,
      })[name]
  )
  const [address, setAddress] = useSearchParams()
  // What is open over the record shows the tab it belongs to.
  const form = useMatch("/employees/:code/edit/:form")?.params.form
  const isDocumentOpen = useMatch("/employees/:code/documents/:id") !== null
  const wanted = address.get("tab") ?? tabOf(isDocumentOpen ? "document" : form)
  const tab = tabs.find((name) => name === wanted) ?? "profile"
  const openTab = (name: RecordTab) =>
    setAddress(name === "profile" ? {} : { tab: name }, { replace: true })

  return (
    <>
      <RecordHeader
        code={identity.code}
        about={job.current?.designation}
        badge={status && <StatusBadge status={status.status} />}
        actions={
          record.relation !== "other" && (
            <>
              {[
                { to: "leave", label: "Leave", icon: CalendarDaysIcon },
                { to: "attendance", label: "Attendance", icon: ClockIcon },
              ].map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={`/employees/${identity.code}/${to}`}
                  aria-label={`Open: ${label}`}
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  <Icon />
                  {label}
                </Link>
              ))}
              {mayEdit("photo") && (
                <Link
                  to={`/employees/${identity.code}/edit/photo`}
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  <CameraIcon />
                  Edit photo
                </Link>
              )}
            </>
          )
        }
      />

      {tabs.length === 1 ? (
        <CardColumns>{contents.profile}</CardColumns>
      ) : (
        <Tabs value={tab} onValueChange={openTab} className="gap-4">
          <PageTabs>
            {tabs.map((name) => (
              <TabsTrigger key={name} value={name}>
                {recordTabs[name]}
              </TabsTrigger>
            ))}
          </PageTabs>
          {tabs.map((name) => (
            <TabsContent key={name} value={name}>
              <CardColumns>{contents[name]}</CardColumns>
            </TabsContent>
          ))}
        </Tabs>
      )}
    </>
  )
}

/** For a record that was added by mistake. */
function DeleteRecord({ record }: { record: EmployeeRecord }) {
  const navigate = useNavigate()
  const { code, fullName } = record.identity
  const { mutate, error, isPending } = useDeleteRecord(code)
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Added by mistake?</CardTitle>
        <CardDescription>
          This record can be deleted until something is saved about the person,
          such as leave, attendance or a letter.
        </CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" onClick={() => setIsOpen(true)}>
            Delete
          </Button>
        </CardAction>
      </CardHeader>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this record?</DialogTitle>
            <DialogDescription>
              Everything about {fullName}, {code}, is deleted and can't be
              brought back. For someone who left, change the status instead.
            </DialogDescription>
          </DialogHeader>
          <p role="alert" className="text-sm text-destructive">
            {error && "Not deleted. Reload the page, then try again."}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)}>
              Keep it
            </Button>
            <WaitingButton
              variant="destructive"
              isWaiting={isPending}
              onClick={() =>
                mutate(undefined, {
                  onSuccess: () => void navigate("/employees"),
                })
              }
            >
              Delete record
            </WaitingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RecordSkeleton() {
  return (
    <Loading>
      <div className="grid items-start gap-4 @2xl:grid-cols-2">
        <DetailsSkeleton title="Work" rows={8} />
        <DetailsSkeleton rows={5} />
        <DetailsSkeleton rows={2} />
        <DetailsSkeleton rows={6} />
      </div>
    </Loading>
  )
}

export function EmployeePage() {
  const { code = "" } = useParams()
  const { data: record, error, refetch } = useQuery(employeeQuery(code))

  return (
    <div className="flex flex-col gap-4">
      {record && !error ? (
        <Record record={record} />
      ) : (
        <>
          <RecordHeader code={code} isLoading={!error} />
          {error ? (
            <LoadProblem error={error} retry={refetch} />
          ) : (
            <RecordSkeleton />
          )}
        </>
      )}
    </div>
  )
}
