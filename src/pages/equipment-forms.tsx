import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { Modal, useLeave } from "@/components/modal"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { CheckField } from "@/components/check-field"
import { EmployeeField } from "@/components/employee-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { SearchSelect } from "@/components/search-select"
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
  employeesQuery,
  equipmentQuery,
  fieldProblem,
  listsQuery,
  meQuery,
  Refused,
  useMoveEquipment,
  useSaveEquipment,
  useSaveRepair,
} from "@/lib/api"
import { readText } from "@/lib/record-form"
import { buttonTones, statuses } from "@/lib/status"
import {
  equipmentStates,
  highestAmount,
  warrantyDays,
  type EquipmentDetails,
  type EquipmentState,
  type Repair,
} from "../../shared/equipment"
import type { ListEntry } from "../../shared/lists"
import { officeToday } from "../../shared/today"

export function EquipmentFormPage() {
  const { id } = useParams()
  const lists = useQuery(listsQuery)
  const equipment = useQuery({ ...equipmentQuery(id ?? ""), enabled: !!id })
  const error = lists.error ?? equipment.error
  const isLoaded = lists.data && (!id || equipment.data)

  return (
    <Modal
      title={id ? "Edit equipment" : "New equipment"}
      parent={id ? `/equipment/${id}` : "/equipment"}
    >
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
          <FormSkeleton fields={8} />
        </Loading>
      )}
    </Modal>
  )
}

function EquipmentForm({
  equipment,
  types,
}: {
  equipment: EquipmentDetails | undefined
  types: ListEntry[]
}) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useSaveEquipment(equipment?.id)
  const [shared, setShared] = useState(equipment?.shared ?? false)
  const [state, setState] = useState<EquipmentState>(
    equipment?.state ?? "in_use"
  )
  // What someone has comes back first, unless it is lost.
  const states = equipmentStates.filter(
    (one) =>
      !equipment?.holder || ["in_use", "lost", equipment.state].includes(one)
  )
  const stateItems = states.map((value) => ({
    value,
    label: value === "in_use" ? "In use" : statuses[value].label,
  }))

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
        location: optional("location"),
        shared,
        purchasedOn: optional("purchasedOn"),
        price: readAmount(form, "price"),
        supplier: optional("supplier"),
        warrantyEndsOn: optional("warrantyEndsOn"),
        ...(equipment && { state }),
      },
      { onSuccess: ({ id }) => leave(`/equipment/${id}`) }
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
      <FormSection title="Details">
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
        <FormField
          id="location"
          label="Location"
          help="Where it stands or is kept."
        >
          <Input
            id="location"
            name="location"
            placeholder="Such as 2nd floor, meeting room"
            defaultValue={equipment?.location ?? undefined}
            maxLength={100}
            autoComplete="off"
          />
        </FormField>
        {!equipment?.holder && (
          <CheckField
            id="shared"
            label="Shared by the office"
            help="Such as a printer, an AC or furniture. It can't be given to one person."
            checked={shared}
            onChange={setShared}
          />
        )}
        {equipment && (
          <FormField
            id="state"
            label="Condition"
            help={
              equipment.holder
                ? "Take it back before it is sold or no longer in use. If it is lost, the record keeps who had it."
                : undefined
            }
            problem={fieldProblem(
              error,
              "state",
              "Finish the repair or take it back first."
            )}
          >
            <Select
              items={stateItems}
              value={state}
              onValueChange={(value) => value && setState(value)}
            >
              <SelectTrigger id="state" className="w-full">
                <SelectValue placeholder="Choose one" />
              </SelectTrigger>
              <SelectContent>
                {stateItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}
        <FormField id="note" label="Note">
          <Textarea
            id="note"
            name="note"
            placeholder="Such as: comes with a charger and a bag"
            defaultValue={equipment?.note ?? undefined}
            maxLength={1000}
          />
        </FormField>
      </FormSection>
      <FormSection title="Purchase and warranty">
        <FormField id="purchasedOn" label="Bought on">
          <Input
            id="purchasedOn"
            name="purchasedOn"
            type="date"
            defaultValue={equipment?.purchasedOn ?? undefined}
          />
        </FormField>
        <FormField id="price" label="Price in taka">
          <AmountInput
            id="price"
            placeholder="Such as 85000"
            amount={equipment?.price}
          />
        </FormField>
        <FormField id="supplier" label="Supplier">
          <Input
            id="supplier"
            name="supplier"
            placeholder="Such as the name of the shop"
            defaultValue={equipment?.supplier ?? undefined}
            maxLength={150}
            autoComplete="off"
          />
        </FormField>
        <FormField
          id="warrantyEndsOn"
          label="Warranty until"
          help={`IT gets a reminder ${warrantyDays} days before.`}
        >
          <Input
            id="warrantyEndsOn"
            name="warrantyEndsOn"
            type="date"
            defaultValue={equipment?.warrantyEndsOn ?? undefined}
          />
        </FormField>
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

function AmountInput({
  id,
  placeholder,
  amount,
}: {
  id: string
  placeholder: string
  amount: number | null | undefined
}) {
  return (
    <Input
      id={id}
      name={id}
      type="number"
      inputMode="numeric"
      min={0}
      max={highestAmount}
      step={1}
      placeholder={placeholder}
      defaultValue={amount ?? undefined}
    />
  )
}

function readAmount(form: FormData, name: string) {
  const text = readText(form, name)
  return text === "" ? null : Number(text)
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
    <Modal title={title} parent={`/equipment/${id}`}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : equipment ? (
        children(equipment)
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </Modal>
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
  const leave = useLeave()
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
      { onSuccess: () => leave(backTo) }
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
        <EmployeeField
          people={people.filter(
            ({ code, status }) =>
              code !== me.employee?.code && status !== "left"
          )}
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
  const leave = useLeave()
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
      { onSuccess: () => leave(backTo) }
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

/** Adds a repair, finishes the one that is going on, or corrects an old one. */
export function RepairPage() {
  const { repairId } = useParams()

  return (
    <MovePage title={repairId ? "Repair" : "New repair"}>
      {(equipment) => {
        const repair = equipment.repairs.find(({ id }) => id === repairId)
        return repairId && !repair ? (
          <LoadProblem
            error={new Refused({ error: "not_found" })}
            retry={() => undefined}
          />
        ) : (
          <RepairForm equipment={equipment} repair={repair} />
        )
      }}
    </MovePage>
  )
}

function RepairForm({
  equipment,
  repair,
}: {
  equipment: EquipmentDetails
  repair: Repair | undefined
}) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useSaveRepair(
    equipment.id,
    repair?.id
  )
  const [startedOn, setStartedOn] = useState(repair?.startedOn ?? officeToday())
  const backTo = `/equipment/${equipment.id}`
  const isTaken = error instanceof Refused && error.code === "already_pending"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const optional = (name: string) => readText(form, name).trim() || null
    mutate(
      {
        problem: readText(form, "problem").trim(),
        repairer: optional("repairer"),
        startedOn,
        endedOn: optional("endedOn"),
        work: optional("work"),
        cost: readAmount(form, "cost"),
      },
      { onSuccess: () => leave(backTo) }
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
        <FormField
          id="problem"
          label="Problem"
          problem={fieldProblem(error, "problem", "Enter what is wrong.")}
        >
          <Input
            id="problem"
            name="problem"
            placeholder="Such as: the screen flickers"
            defaultValue={repair?.problem}
            maxLength={500}
            autoComplete="off"
            required
          />
        </FormField>
        <FormField id="repairer" label="Repaired by">
          <Input
            id="repairer"
            name="repairer"
            placeholder="Such as the name of the shop"
            defaultValue={repair?.repairer ?? undefined}
            maxLength={150}
            autoComplete="off"
          />
        </FormField>
        <FormField
          id="startedOn"
          label="Sent on"
          problem={fieldProblem(
            error,
            "startedOn",
            "Choose a day up to today."
          )}
        >
          <Input
            id="startedOn"
            type="date"
            value={startedOn}
            onChange={(event) => setStartedOn(event.target.value)}
            max={officeToday()}
            required
          />
        </FormField>
      </FormSection>
      <FormSection title="When it is finished">
        <FormField
          id="endedOn"
          label="Came back on"
          help="Leave this empty while it is being repaired."
          problem={
            isTaken
              ? "Another repair of this is still going on. Finish that one first."
              : fieldProblem(
                  error,
                  "endedOn",
                  "Choose the day it came back, up to today."
                )
          }
        >
          <Input
            id="endedOn"
            name="endedOn"
            type="date"
            defaultValue={repair?.endedOn ?? undefined}
            min={startedOn}
            max={officeToday()}
          />
        </FormField>
        <FormField id="work" label="What was done">
          <Textarea
            id="work"
            name="work"
            placeholder="Such as: a new screen, with 6 months of warranty"
            defaultValue={repair?.work ?? undefined}
            maxLength={1000}
          />
        </FormField>
        <FormField id="cost" label="Cost in taka">
          <AmountInput
            id="cost"
            placeholder="Such as 4500"
            amount={repair?.cost}
          />
        </FormField>
      </FormSection>
      <FormFooter
        label={repair ? "Save repair" : "Add repair"}
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}
