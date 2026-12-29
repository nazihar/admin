import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { DateInput } from "@/components/date-input"
import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { BackgroundFields, BackgroundForm } from "@/components/background-form"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { DocumentForm } from "@/components/document-form"
import { FormSection } from "@/components/form-section"
import { AttendanceSetupForm } from "@/components/attendance-setup-form"
import {
  ConsentForm,
  HrNoteForm,
  WithdrawConsentForm,
} from "@/components/hr-forms"
import { JobFields, readJobFields } from "@/components/job-fields"
import { LoadProblem } from "@/components/load-problem"
import { PhotoForm } from "@/components/photo-form"
import { RecordHeader } from "@/components/record-header"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  employeeQuery,
  employeesQuery,
  fieldProblem,
  newEmployeeOptionsQuery,
  Refused,
  requestQuery,
  requestsQuery,
  useAnswerRequest,
  useSuggestChange,
} from "@/lib/api"
import {
  changedValues,
  recordForms,
  startingValues,
  type RecordField,
} from "@/lib/record-fields"
import { officialIdLabels, suggestSectionLabels } from "@/lib/labels"
import { recordPath } from "@/lib/record-tabs"
import { readText, useRecordForm } from "@/lib/record-form"
import { buttonTones, statuses } from "@/lib/status"
import { canSuggest } from "../../shared/access"
import type { EditablePart } from "../../shared/editing"
import type { SuggestSection } from "../../shared/suggestions"
import {
  officialIdFields,
  type OfficialIdChanges,
  type OfficialIdField,
} from "../../shared/official-ids"
import { employeeCodePrefix } from "../../shared/employee-code"
import type { EmployeeRecord } from "../../shared/employees"
import {
  employmentStatuses,
  type EmploymentStatus,
} from "../../shared/employment"

type FormProps = { record: EmployeeRecord }

const otherForms: Record<
  string,
  { title: string; Form: (props: FormProps) => ReactNode }
> = {
  photo: { title: "Photo", Form: PhotoForm },
  "emergency-contacts": {
    title: "Emergency contacts",
    Form: EmergencyContactsForm,
  },
  "official-ids": { title: "Official IDs", Form: OfficialIdsForm },
  more: { title: "More details", Form: CustomFieldsForm },
  background: { title: "Background", Form: BackgroundForm },
  consent: { title: "Consent", Form: ConsentForm },
  "withdraw-consent": { title: "Withdraw consent", Form: WithdrawConsentForm },
  document: { title: "Add a document", Form: DocumentForm },
  attendance: { title: "Attendance setup", Form: AttendanceSetupForm },
  note: { title: "HR note", Form: HrNoteForm },
  job: { title: "Job change", Form: JobForm },
  status: { title: "Status change", Form: StatusForm },
}

const isPart = (form: string): form is EditablePart =>
  Object.hasOwn(recordForms, form)

const isSuggestable = (form: string): form is SuggestSection =>
  Object.hasOwn(suggestSectionLabels, form) &&
  canSuggest("self", form as SuggestSection)

/** People change these on their own record at once. */
const ownForms = ["personalContact", "emergency-contacts", "photo", "document"]

/** These have one or two fields, so a dialog is enough. */
const shortForms = ["photo", "consent", "withdraw-consent", "note"]

/** A person can have a long list of schools and employers. */
export function EditBackgroundPage() {
  const { code = "" } = useParams()
  return (
    <>
      <RecordHeader code={code} page="Background" />
      <EditRecord code={code} form="background" />
    </>
  )
}

export function EditRecordPage() {
  const { code = "", form = "" } = useParams()
  const title = titleOf(form)

  return (
    <Modal
      title={title ?? "Not found"}
      parent={recordPath(code, form)}
      kind={shortForms.includes(form) ? "dialog" : "drawer"}
    >
      <EditRecord code={code} form={form} />
    </Modal>
  )
}

const titleOf = (form: string): string | undefined =>
  isPart(form)
    ? recordForms[form].title
    : Object.hasOwn(otherForms, form)
      ? otherForms[form].title
      : undefined

function EditRecord({ code, form }: { code: string; form: string }) {
  const { data: record, error, refetch } = useQuery(employeeQuery(code))
  const other = Object.hasOwn(otherForms, form) ? otherForms[form] : null

  const problem = (error: "not_found" | "not_allowed") => (
    <LoadProblem error={new Refused({ error })} retry={refetch} />
  )

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!titleOf(form)) return problem("not_found")
  if (!record)
    return (
      <Loading>
        <FormSkeleton fields={6} />
      </Loading>
    )

  const mayEdit =
    record.relation === "hr" ||
    (record.relation === "self" &&
      (ownForms.includes(form) || isSuggestable(form)))
  if (!mayEdit) return problem("not_allowed")
  if (record.relation === "self" && isSuggestable(form)) {
    return <SuggestForm record={record} section={form} />
  }
  if (isPart(form)) return <PartForm record={record} part={form} />
  return other && <other.Form record={record} />
}

/** Saves at once. */
function PartForm({ record, part }: FormProps & { part: EditablePart }) {
  const { save, goBack, formProps, footerProps } = useRecordForm(record)

  return (
    <FieldsForm
      record={record}
      part={part}
      label="Save changes"
      onUnchanged={goBack}
      onSave={(changes) => save({ type: "part", part, changes })}
      onChange={formProps.onChange}
      footerProps={footerProps}
    />
  )
}

/** Opens the values that wait for HR already, if there are any. */
function SuggestForm({
  record,
  section,
}: FormProps & { section: SuggestSection }) {
  const lists = useQuery(requestsQuery)
  const waitingId = lists.data?.mine.find(
    (request) =>
      request.kind === "profile_change" &&
      request.section === section &&
      request.status === "pending"
  )?.id
  const waiting = useQuery({
    ...requestQuery(waitingId ?? ""),
    enabled: waitingId !== undefined,
  })

  const error = lists.error ?? waiting.error
  if (error) {
    return (
      <LoadProblem
        error={error}
        retry={() => (lists.error ? lists.refetch() : waiting.refetch())}
      />
    )
  }
  if (!lists.data || (waitingId && !waiting.data)) {
    return (
      <Loading>
        <FormSkeleton fields={6} />
      </Loading>
    )
  }
  const changes =
    waiting.data?.kind === "profile_change" ? waiting.data.changes : []
  return (
    <SuggestFields
      key={waitingId}
      record={record}
      section={section}
      waitingId={waitingId}
      suggested={{
        ...record,
        [section]: {
          ...record[section],
          ...Object.fromEntries(
            changes.map(({ field, after }) => [field, after])
          ),
        },
      }}
    />
  )
}

/** Sends the changes to HR, for the employee themselves. */
function SuggestFields({
  record,
  section,
  waitingId,
  suggested,
}: FormProps & {
  section: SuggestSection
  waitingId: string | undefined
  /** The record as it would be with the changes that wait. */
  suggested: EmployeeRecord
}) {
  const leave = useLeave()
  const { mutateAsync, error, isPending, reset } = useSuggestChange(
    section,
    waitingId
  )
  const withdraw = useAnswerRequest({ id: waitingId ?? "" })
  const backTo = recordPath(record.identity.code)
  // With the record's own values again, there is nothing left to ask for.
  async function sendNothing() {
    if (!waitingId) return leave(backTo)
    await withdraw.mutateAsync({ type: "withdraw" })
    return leave(`/requests/${waitingId}`)
  }
  const shared = {
    label: "Send to HR",
    onChange: () => {
      if (error) reset()
    },
    footerProps: {
      error: error ?? withdraw.error,
      isPending: isPending || withdraw.isPending,
      cancelTo: backTo,
    },
  }
  /** Awaited, because the new list of requests can replace this form. */
  async function send(changes: Record<string, unknown>) {
    try {
      const { id } = await mutateAsync(changes)
      leave(`/requests/${id}`)
    } catch (error) {
      if (error instanceof Refused && error.code === "nothing_changed") {
        await sendNothing()
      }
    }
  }
  const run = (work: Promise<unknown>) =>
    // The form shows what went wrong.
    void work.catch(() => undefined)

  return (
    <>
      <p className="text-sm text-muted-foreground">
        HR checks your changes before they appear on your record.
        {waitingId &&
          " These values are waiting for HR already. You can still change them."}
      </p>
      {section === "background" ? (
        <BackgroundFields
          {...shared}
          record={suggested}
          onSave={(changes) => run(send(changes))}
        />
      ) : (
        <FieldsForm
          {...shared}
          record={record}
          shown={suggested}
          part={section}
          onUnchanged={() => run(sendNothing())}
          onSave={(changes) => run(send(changes))}
        />
      )}
    </>
  )
}

function FieldsForm({
  record,
  shown = record,
  part,
  label,
  onUnchanged,
  onSave,
  onChange,
  footerProps,
}: FormProps & {
  /** What the fields start with, if that isn't what the record says. */
  shown?: EmployeeRecord
  part: EditablePart
  label: string
  onUnchanged: () => void
  onSave: (changes: Record<string, unknown>) => void
  onChange: () => void
  footerProps: { error: Error | null; isPending: boolean; cancelTo: string }
}) {
  const { title, fields } = recordForms[part]
  const [before] = useState(() => startingValues(record, part))
  const [start] = useState(() => startingValues(shown, part))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const after = Object.fromEntries(
      fields.map(({ name }) => [name, readText(form, name)])
    )
    const changes = changedValues(fields, before, after)
    if (Object.keys(changes).length === 0) onUnchanged()
    else onSave(changes)
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onChange={onChange}
      onSubmit={handleSubmit}
    >
      <FormSection title={title}>
        {fields.map((field) => (
          <FormField
            key={field.name}
            id={field.name}
            label={field.label}
            problem={fieldProblem(footerProps.error, field.name, field.problem)}
          >
            <FieldInput field={field} value={start[field.name]} />
          </FormField>
        ))}
      </FormSection>
      <FormFooter label={label} {...footerProps} />
    </Form>
  )
}

function FieldInput({ field, value }: { field: RecordField; value: string }) {
  const { name, kind, placeholder, required } = field
  const common = {
    id: name,
    name,
    placeholder,
    required,
    defaultValue: value,
    autoComplete: "off",
  }

  if (kind === "code") {
    return (
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>{employeeCodePrefix}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput {...common} inputMode="numeric" />
      </InputGroup>
    )
  }
  if (kind === "choice") {
    // Keep an older answer that is not in the list, and allow clearing it.
    const choices = [...new Set([...(field.choices ?? []), value])].filter(
      Boolean
    )
    return (
      <Select name={name} defaultValue={value || null}>
        <SelectTrigger id={name} className="w-full">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={null}>Not added</SelectItem>
          {choices.map((choice) => (
            <SelectItem key={choice} value={choice}>
              {choice}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  if (kind === "days") {
    return <Input {...common} type="number" min={0} max={365} step={1} />
  }
  if (kind === "date") return <DateInput {...common} />
  return <Input {...common} type={kind} />
}

function EmergencyContactsForm({ record }: FormProps) {
  const { save, formProps, footerProps } = useRecordForm(record)
  const [people] = useState(() => record.emergencyContacts ?? [])
  // The second person is optional, but half of one can't be saved.
  const [hasSecond, setHasSecond] = useState(people.length > 1)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const contacts = [0, 1]
      .map((index) => ({
        name: readText(form, `name-${index}`).trim(),
        relationship: readText(form, `relationship-${index}`).trim(),
        phone: readText(form, `phone-${index}`).trim(),
      }))
      .filter(({ name }) => name !== "")
    save({ type: "emergencyContacts", contacts })
  }

  return (
    <Form
      {...formProps}
      onSubmit={handleSubmit}
      onInput={(event) => {
        const form = new FormData(event.currentTarget)
        setHasSecond(
          ["name", "relationship", "phone"].some(
            (field) => readText(form, `${field}-1`).trim() !== ""
          )
        )
      }}
    >
      {["First person to call", "Second person (optional)"].map(
        (title, index) => {
          const required = index === 0 || hasSecond
          const person = people.at(index)
          return (
            <FormSection key={title} title={title}>
              <FormField id={`name-${index}`} label="Name">
                <Input
                  id={`name-${index}`}
                  name={`name-${index}`}
                  placeholder="Full name"
                  defaultValue={person?.name}
                  maxLength={200}
                  autoComplete="off"
                  required={required}
                />
              </FormField>
              <FormField id={`relationship-${index}`} label="Relationship">
                <Input
                  id={`relationship-${index}`}
                  name={`relationship-${index}`}
                  placeholder="How they are related"
                  defaultValue={person?.relationship}
                  maxLength={100}
                  autoComplete="off"
                  required={required}
                />
              </FormField>
              <FormField id={`phone-${index}`} label="Phone">
                <Input
                  id={`phone-${index}`}
                  name={`phone-${index}`}
                  type="tel"
                  placeholder="01XXX XXXXXX"
                  defaultValue={person?.phone}
                  pattern="\+?[0-9][0-9 \-]{5,19}"
                  title="A phone number, such as 01000 000000"
                  autoComplete="off"
                  required={required}
                />
              </FormField>
            </FormSection>
          )
        }
      )}
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}

const customProblems = {
  text: "Enter at most 500 letters.",
  date: "Enter a date.",
  choice: "Choose one from the list.",
}

/** The fields that HR added in settings. */
function CustomFieldsForm({ record }: FormProps) {
  const { error, save, goBack, formProps, footerProps } = useRecordForm(record)
  const [customFields] = useState(() => record.customFields ?? [])
  const fields = customFields.map(
    ({ id, name, kind, choices }): RecordField => ({
      name: id,
      label: name,
      kind,
      choices,
      placeholder: kind === "choice" ? "Choose one" : "Type an answer",
      problem: customProblems[kind],
    })
  )
  const before = Object.fromEntries(
    customFields.map(({ id, value }) => [id, value ?? ""])
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const after = Object.fromEntries(
      fields.map(({ name }) => [name, readText(form, name)])
    )
    const answers = changedValues(fields, before, after)
    if (Object.keys(answers).length === 0) goBack()
    else save({ type: "customFields", answers })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="More details">
        {fields.map((field) => (
          <FormField
            key={field.name}
            id={field.name}
            label={field.label}
            problem={fieldProblem(error, field.name, field.problem)}
          >
            <FieldInput field={field} value={before[field.name]} />
          </FormField>
        ))}
      </FormSection>
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}

const officialIdHints: Record<
  OfficialIdField,
  { placeholder: string; problem: string }
> = {
  nid: {
    placeholder: "10, 13 or 17 digits",
    problem: "An NID number has 10, 13 or 17 digits.",
  },
  passport: {
    placeholder: "Such as A00000000",
    problem: "A passport number has 6 to 12 letters and digits.",
  },
  tin: { placeholder: "12 digits", problem: "A TIN has 12 digits." },
}

/** Saved numbers are not shown here, so nobody sees one without asking. */
function OfficialIdsForm({ record }: FormProps) {
  const { error, save, goBack, formProps, footerProps } = useRecordForm(record)
  const [removed, setRemoved] = useState<OfficialIdField[]>([])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const changes: OfficialIdChanges = {}
    for (const field of officialIdFields) {
      const text = readText(form, field).trim()
      if (removed.includes(field)) changes[field] = null
      else if (text !== "") changes[field] = text
    }
    if (Object.keys(changes).length === 0) goBack()
    else save({ type: "officialIds", changes })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Official IDs">
        {officialIdFields.map((field) => {
          const isSaved = record.officialIds?.[field]
          const { placeholder, problem } = officialIdHints[field]
          return (
            <FormField
              key={field}
              id={field}
              label={officialIdLabels[field]}
              problem={fieldProblem(error, field, problem)}
            >
              <Input
                id={field}
                name={field}
                placeholder={isSaved ? "Saved. Type to replace." : placeholder}
                maxLength={40}
                autoComplete="off"
                disabled={removed.includes(field)}
              />
              {isSaved && (
                <Label className="font-normal">
                  <Checkbox
                    checked={removed.includes(field)}
                    onCheckedChange={(checked) =>
                      setRemoved((fields) =>
                        checked
                          ? [...fields, field]
                          : fields.filter((other) => other !== field)
                      )
                    }
                  />
                  Remove the saved number
                </Label>
              )}
            </FormField>
          )
        })}
      </FormSection>
      <FormFooter label="Save changes" {...footerProps} />
    </Form>
  )
}

function StartDateField({
  record,
  error,
}: FormProps & { error: Error | null }) {
  return (
    <FormField
      id="effectiveFrom"
      label="Starts on"
      help="Can be in the future. The current entry stays in the history."
      problem={fieldProblem(
        error,
        "effectiveFrom",
        "Choose a date after they joined."
      )}
    >
      <DateInput
        id="effectiveFrom"
        name="effectiveFrom"
        min={record.job.joiningDate}
        required
      />
    </FormField>
  )
}

function JobForm({ record }: FormProps) {
  const { error, save, formProps, footerProps } = useRecordForm(record)
  const options = useQuery(newEmployeeOptionsQuery)
  const everyone = useQuery(employeesQuery)

  const loadError = options.error ?? everyone.error
  if (loadError) {
    return (
      <LoadProblem
        error={loadError}
        retry={() => Promise.all([options.refetch(), everyone.refetch()])}
      />
    )
  }
  if (!options.data || !everyone.data) {
    return (
      <Loading>
        <FormSkeleton fields={6} />
      </Loading>
    )
  }

  // Names are unique in each list, so they lead back to the right entry.
  const job = record.job.current
  const idOf = (list: { id: string; name: string }[], name?: string | null) =>
    list.find((choice) => choice.name === name)?.id
  const current = {
    departmentId: idOf(options.data.departments, job?.department),
    designationId: idOf(options.data.designations, job?.designation),
    locationId: idOf(options.data.locations, job?.location),
    managerId: everyone.data.find(({ code }) => code === job?.manager?.code)
      ?.id,
    employmentType: job?.employmentType,
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save({
      type: "job",
      change: {
        effectiveFrom: readText(form, "effectiveFrom"),
        ...readJobFields(form),
      },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Job change">
        <StartDateField record={record} error={error} />
        <JobFields
          options={options.data}
          everyone={everyone.data}
          error={error}
          employeeId={record.id}
          current={current}
        />
      </FormSection>
      <FormFooter label="Save job change" {...footerProps} />
    </Form>
  )
}

const statusItems = employmentStatuses.map((value) => ({
  value,
  label: statuses[value].label,
}))

function StatusForm({ record }: FormProps) {
  const { error, save, formProps, footerProps } = useRecordForm(record)
  const [status, setStatus] = useState<EmploymentStatus | null>(null)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!status) return
    const form = new FormData(event.currentTarget)
    save({
      type: "status",
      change: {
        effectiveFrom: readText(form, "effectiveFrom"),
        status,
        leavingReason: readText(form, "leavingReason") || null,
      },
    })
  }

  return (
    <Form {...formProps} onSubmit={handleSubmit}>
      <FormSection title="Status change">
        <FormField id="status" label="New status">
          <Select
            name="status"
            items={statusItems}
            value={status}
            onValueChange={setStatus}
            required
          >
            <SelectTrigger id="status" className="w-full">
              <SelectValue placeholder="Choose a status" />
            </SelectTrigger>
            <SelectContent>
              {statusItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <StartDateField record={record} error={error} />
        {status === "left" && (
          <FormField
            id="leavingReason"
            label="Reason for leaving"
            help="Only HR can see this. Their login stops on the start date."
          >
            <Input
              id="leavingReason"
              name="leavingReason"
              placeholder="Why they are leaving"
              maxLength={500}
              autoComplete="off"
            />
          </FormField>
        )}
      </FormSection>
      <FormFooter
        label="Save status"
        className={status ? buttonTones[statuses[status].tone] : undefined}
        {...footerProps}
      />
    </Form>
  )
}
