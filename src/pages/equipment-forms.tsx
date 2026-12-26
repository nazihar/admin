import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"

import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { EquipmentBreadcrumb } from "@/components/equipment-breadcrumb"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { SearchSelect } from "@/components/search-select"
import { TaskPersonField } from "@/components/task-fields"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  employeesQuery,
  equipmentQuery,
  fieldProblem,
  listsQuery,
  meQuery,
  useMoveEquipment,
  useSaveEquipment,
} from "@/lib/api"
import { readText } from "@/lib/record-form"
import { buttonTones, statuses } from "@/lib/status"
import type { EquipmentDetails } from "../../shared/equipment"
import type { ListEntry } from "../../shared/lists"
import { officeToday } from "../../shared/today"

export function EquipmentFormPage() {
  const { id } = useParams()
  const lists = useQuery(listsQuery)
  const equipment = useQuery({ ...equipmentQuery(id ?? ""), enabled: !!id })
  const error = lists.error ?? equipment.error
  const isLoaded = lists.data && (!id || equipment.data)

  return (
    <div className="flex flex-col gap-4">
      <EquipmentBreadcrumb
        page={id ? "Edit" : "New equipment"}
        equipment={id ? equipment.data : undefined}
      />
      {error ? (
        <LoadProblem
          error={error}
          retry={() =>
            Promise.all([lists.refetch(), id ? equipment.refetch() : null])
          }
        />
      ) : isLoaded ? (
        <EquipmentForm
          equipment={equipment.data}
          types={lists.data.equipmentTypes}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </div>
  )
}

function EquipmentForm({
  equipment,
  types,
}: {
  equipment: EquipmentDetails | undefined
  types: ListEntry[]
}) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useSaveEquipment(equipment?.id)
  const [active, setActive] = useState(equipment?.status !== "retired")
  const canRetire = equipment && equipment.status !== "given"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const optional = (name: string) => readText(form, name).trim() || null
    mutate(
      {
        name: readText(form, "name"),
        typeId: readText(form, "typeId"),
        tag: optional("tag"),
        serialNumber: optional("serialNumber"),
        note: optional("note"),
        ...(canRetire && { active }),
      },
      { onSuccess: ({ id }) => void navigate(`/equipment/${id}`) }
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
      <FormSection title="Equipment">
        <FormField
          id="name"
          label="Name"
          problem={fieldProblem(error, "name", "Enter a name.")}
        >
          <Input
            id="name"
            name="name"
            placeholder="Such as Dell Latitude 5440"
            defaultValue={equipment?.name}
            maxLength={150}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField
          id="typeId"
          label="Type"
          problem={fieldProblem(error, "typeId", "Choose a type.")}
        >
          <SearchSelect
            id="typeId"
            placeholder="Search types"
            options={types
              .filter(({ id, active }) => active || id === equipment?.typeId)
              .map(({ id, name }) => ({ value: id, label: name }))}
            defaultValue={equipment?.typeId}
            required
          />
        </FormField>
        <FormField
          id="tag"
          label="Sticker number"
          help="The company's own number for it, if it has one."
          problem={fieldProblem(
            error,
            "tag",
            "Other equipment already has this number."
          )}
        >
          <Input
            id="tag"
            name="tag"
            placeholder="Such as IT-014"
            defaultValue={equipment?.tag ?? undefined}
            maxLength={50}
            autoComplete="off"
          />
        </FormField>
        <FormField
          id="serialNumber"
          label="Serial number"
          help="The number from the maker."
        >
          <Input
            id="serialNumber"
            name="serialNumber"
            placeholder="Such as 5CD1234XYZ"
            defaultValue={equipment?.serialNumber ?? undefined}
            maxLength={100}
            autoComplete="off"
          />
        </FormField>
        <div className="sm:col-span-2">
          <FormField id="note" label="Note">
            <Textarea
              id="note"
              name="note"
              placeholder="Such as: comes with a charger and a bag"
              defaultValue={equipment?.note ?? undefined}
              maxLength={1000}
            />
          </FormField>
        </div>
        {canRetire && (
          <CheckField
            id="active"
            label="In use"
            help="Without this, it can't be given to anyone. Its history stays."
            checked={active}
            onChange={setActive}
          />
        )}
      </FormSection>
      <FormFooter
        label={equipment ? "Save changes" : "Add equipment"}
        error={error}
        isPending={isPending}
        cancelTo={equipment ? `/equipment/${equipment.id}` : "/equipment"}
      />
    </Form>
  )
}

/** Loads the equipment that a form is about. */
function MovePage({
  title,
  children,
}: {
  title: string
  children: (equipment: EquipmentDetails) => ReactNode
}) {
  const { id = "" } = useParams()
  const { data: equipment, error, refetch } = useQuery(equipmentQuery(id))

  return (
    <div className="flex flex-col gap-4">
      <EquipmentBreadcrumb page={title} equipment={equipment} />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : equipment ? (
        children(equipment)
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </div>
  )
}

export function GiveEquipmentPage() {
  return (
    <MovePage title="Give to someone">
      {(equipment) => <GiveForm equipment={equipment} />}
    </MovePage>
  )
}

function DateField({ label, error }: { label: string; error: Error | null }) {
  return (
    <FormField
      id="date"
      label={label}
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
  )
}

function GiveForm({ equipment }: { equipment: EquipmentDetails }) {
  const navigate = useNavigate()
  const { data: people } = useQuery(employeesQuery)
  const { data: me } = useQuery(meQuery)
  const { mutate, error, isPending, reset } = useMoveEquipment(equipment.id)
  const backTo = `/equipment/${equipment.id}`

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        type: "give",
        values: {
          person: readText(form, "person"),
          date: readText(form, "date"),
        },
      },
      { onSuccess: () => void navigate(backTo) }
    )
  }

  if (!people || !me)
    return (
      <Loading>
        <FormSkeleton fields={5} />
      </Loading>
    )
  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title={equipment.name}>
        {/* Someone else in HR records what HR staff get themselves. */}
        <TaskPersonField
          people={people.filter(({ code }) => code !== me.employee?.code)}
          code={null}
          error={error}
        />
        <DateField label="Given on" error={error} />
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

export function ReturnEquipmentPage() {
  return (
    <MovePage title="Take back">
      {(equipment) => <ReturnForm equipment={equipment} />}
    </MovePage>
  )
}

function ReturnForm({ equipment }: { equipment: EquipmentDetails }) {
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useMoveEquipment(equipment.id)
  const backTo = `/equipment/${equipment.id}`

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutate(
      {
        type: "return",
        values: {
          date: readText(form, "date"),
          note: readText(form, "note").trim() || null,
        },
      },
      { onSuccess: () => void navigate(backTo) }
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
      <FormSection title={equipment.name}>
        {equipment.holder && (
          <p className="text-sm sm:col-span-2">
            <PersonName
              name={equipment.holder.fullName}
              code={equipment.holder.code}
            />
          </p>
        )}
        <DateField label="Returned on" error={error} />
        <div className="sm:col-span-2">
          <FormField id="note" label="Note">
            <Textarea
              id="note"
              name="note"
              placeholder="Such as: the charger is missing"
              maxLength={1000}
            />
          </FormField>
        </div>
      </FormSection>
      <FormFooter
        label="Take back"
        className={buttonTones[statuses.available.tone]}
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
