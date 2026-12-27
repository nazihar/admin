import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { EmptyState } from "@/components/empty-state"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { SearchSelect } from "@/components/search-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  employeeQuery,
  equipmentListQuery,
  fieldProblem,
  meQuery,
  officeRequestQuery,
  Refused,
  useMoveOfficeRequest,
  useSendOfficeRequest,
} from "@/lib/api"
import { officeKindLabels } from "@/lib/labels"
import { readText } from "@/lib/record-form"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { EquipmentSummary, HeldEquipment } from "../../shared/equipment"
import {
  officeKinds,
  type OfficeDetails,
  type OfficeKind,
} from "../../shared/office-requests"
import { officeToday } from "../../shared/today"

const kindItems = officeKinds.map((value) => ({
  value,
  label: officeKindLabels[value],
}))

const examples: Record<OfficeKind, string> = {
  equipment: "Such as: a laptop for field work",
  repair: "Such as: the screen flickers",
  it_help: "Such as: I can't open the shared drive",
  stationery: "Such as: two boxes of A4 paper",
  other: "Such as: the light in the meeting room is broken",
}

const nameWithTag = ({ name, tag }: { name: string; tag: string | null }) =>
  [name, tag].filter(Boolean).join(", ")

export function NewOfficeRequestPage() {
  const me = useQuery(meQuery)
  const code = me.data?.employee?.code
  const record = useQuery({ ...employeeQuery(code ?? ""), enabled: !!code })
  const error = me.error ?? record.error

  return (
    <Modal title="New request" parent="/requests">
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([me.refetch(), record.refetch()])}
        />
      ) : me.data && !code ? (
        <EmptyState
          title="Not for this login"
          help="Only employees can send requests."
        />
      ) : record.data ? (
        <NewRequestForm own={record.data.equipment ?? []} />
      ) : (
        <Loading>
          <FormSkeleton fields={3} />
        </Loading>
      )}
    </Modal>
  )
}

function NewRequestForm({ own }: { own: HeldEquipment[] }) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useSendOfficeRequest()
  const [kind, setKind] = useState<OfficeKind | null>(null)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!kind) return
    const form = new FormData(event.currentTarget)
    mutate(
      {
        kind,
        subject: readText(form, "subject"),
        details: readText(form, "details").trim() || null,
        equipmentId:
          kind === "repair" ? readText(form, "equipmentId") || null : null,
      },
      { onSuccess: ({ id }) => leave(`/requests/office/${id}`) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="What you need">
        <FormField
          id="kind"
          label="Kind of request"
          help={
            kind === "equipment"
              ? "Your manager approves this first. Then it goes to IT."
              : "This goes straight to IT."
          }
        >
          <Select
            items={kindItems}
            name="kind"
            value={kind}
            onValueChange={setKind}
            required
          >
            <SelectTrigger id="kind" className="w-full">
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {kindItems.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        {kind === "repair" && own.length > 0 && (
          <FormField
            id="equipmentId"
            label="Your equipment (optional)"
            help="Leave this empty for something else, such as a printer."
            problem={fieldProblem(
              error,
              "equipmentId",
              "You don't have this anymore. Choose something else."
            )}
          >
            <SearchSelect
              id="equipmentId"
              placeholder="Search your equipment"
              options={own.map((one) => ({
                value: one.id,
                label: nameWithTag(one),
              }))}
            />
          </FormField>
        )}
        <FormField
          id="subject"
          label="In a few words"
          problem={fieldProblem(error, "subject", "Enter what you need.")}
        >
          <Input
            id="subject"
            name="subject"
            placeholder={examples[kind ?? "equipment"]}
            maxLength={120}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField id="details" label="Details (optional)">
          <Textarea
            id="details"
            name="details"
            placeholder="Such as why you need it, and by when"
            maxLength={2000}
          />
        </FormField>
      </FormSection>
      <FormFooter
        label="Send request"
        error={error}
        isPending={isPending}
        cancelTo="/requests"
      />
    </Form>
  )
}

/** IT gives something that is available, which also finishes the request. */
export function GiveForRequestPage() {
  const { id = "" } = useParams()
  const request = useQuery(officeRequestQuery(id))
  const equipment = useQuery(equipmentListQuery)
  const error =
    request.error ??
    equipment.error ??
    // Giving it finishes the request, while this is still closing.
    (request.data && !request.data.canGive && request.data.status !== "done"
      ? new Refused({ error: "not_allowed" })
      : null)

  return (
    <Modal title="Give equipment" parent={`/office-requests/${id}`}>
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([request.refetch(), equipment.refetch()])}
        />
      ) : request.data && equipment.data ? (
        <GiveForm
          request={request.data}
          available={equipment.data.filter(
            ({ status }) => status === "available"
          )}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </Modal>
  )
}

function GiveForm({
  request,
  available,
}: {
  request: OfficeDetails
  available: EquipmentSummary[]
}) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useMoveOfficeRequest(request.id)
  const backTo = `/office-requests/${request.id}`

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        type: "give",
        equipmentId: readText(form, "equipmentId"),
        date: readText(form, "date"),
      },
      { onSuccess: () => leave(backTo) }
    )
  }

  if (available.length === 0 && !isPending) {
    return (
      <EmptyState
        title="Nothing is available"
        help="Add the new equipment first, then come back to give it."
        action={
          <Link
            to="/equipment/new"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Add equipment
          </Link>
        }
      />
    )
  }
  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title={request.employee.fullName}>
        <FormField
          id="equipmentId"
          label="Equipment"
          help="Only what is available. This also marks the request as done."
          problem={
            error instanceof Refused && error.code === "already_decided"
              ? "This isn't available anymore, or the request is closed."
              : null
          }
        >
          <SearchSelect
            id="equipmentId"
            placeholder="Search equipment"
            options={available.map((one) => ({
              value: one.id,
              label: nameWithTag(one),
              detail: one.type,
            }))}
            required
          />
        </FormField>
        <FormField
          id="date"
          label="Given on"
          problem={fieldProblem(
            error,
            "date",
            "Enter a date up to today, and not before it last changed hands."
          )}
        >
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={officeToday()}
            max={officeToday()}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter
        label="Give"
        className={buttonTones[statuses.given.tone]}
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
