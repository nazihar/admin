import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { FormField } from "@/components/form-field"
import { SearchSelect } from "@/components/search-select"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { awayWords } from "@/lib/memo-words"
import {
  memoRoles,
  mostApprovers,
  type MemoBox,
  type MemoPerson,
} from "../../shared/memos"

export type Approver = {
  /** Stays the same while the order changes. */
  key: string
  person: string | null
  role: string
  box: MemoBox | null
}

export function RoleSelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (role: string) => void
}) {
  return (
    <Select
      items={memoRoles.map((role) => ({ value: role, label: role }))}
      value={value}
      onValueChange={(role) => role && onChange(role)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Choose one" />
      </SelectTrigger>
      <SelectContent>
        {memoRoles.map((role) => (
          <SelectItem key={role} value={role}>
            {role}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Who signs after the initiator, in this order. */
export function MemoApproversField({
  people,
  approvers,
  onChange,
  problem,
}: {
  people: MemoPerson[]
  approvers: Approver[]
  onChange: (approvers: Approver[]) => void
  problem?: string | null
}) {
  const change = (key: string, changes: Partial<Approver>) =>
    onChange(
      approvers.map((one) => (one.key === key ? { ...one, ...changes } : one))
    )

  function move(index: number, by: 1 | -1) {
    const next = [...approvers]
    const [moved] = next.splice(index, 1)
    next.splice(index + by, 0, moved)
    onChange(next)
  }

  return (
    <div id="approvers" className="col-span-full flex min-w-0 flex-col gap-3">
      <ol aria-label="Approvers" className="flex flex-col gap-3">
        {approvers.map(({ key, person, role }, index) => {
          const chosen = people.find(({ code }) => code === person)
          const position = index + 1
          return (
            <li
              key={key}
              className="grid grid-cols-[1fr_auto] items-start gap-3 rounded-lg border p-3 md:grid-cols-[minmax(0,1fr)_14rem_auto]"
            >
              <div className="max-md:col-span-full">
                <FormField
                  id={`person-${key}`}
                  label={`Approver ${position}`}
                  help={
                    chosen?.awayUntil
                      ? `${awayWords(chosen.awayUntil)}. The memo waits until then.`
                      : undefined
                  }
                  problem={
                    person && !chosen
                      ? "This person can't sign anymore. Choose someone else."
                      : null
                  }
                >
                  <SearchSelect
                    id={`person-${key}`}
                    placeholder="Search employees"
                    people
                    options={people
                      .filter(
                        ({ code }) =>
                          code === person ||
                          !approvers.some((one) => one.person === code)
                      )
                      .map(({ code, fullName }) => ({
                        value: code,
                        label: fullName,
                        detail: code,
                      }))}
                    defaultValue={person}
                    onChange={(code) => change(key, { person: code })}
                    required
                  />
                </FormField>
              </div>
              <FormField id={`role-${key}`} label="Role">
                <RoleSelect
                  id={`role-${key}`}
                  value={role}
                  onChange={(next) => change(key, { role: next })}
                />
              </FormField>
              <div className="flex gap-1 pt-6">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move approver ${position} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move approver ${position} down`}
                  disabled={index === approvers.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove approver ${position}`}
                  onClick={() =>
                    onChange(approvers.filter((one) => one.key !== key))
                  }
                >
                  <Trash2Icon />
                </Button>
              </div>
            </li>
          )
        })}
      </ol>
      {problem && <FieldError>{problem}</FieldError>}
      {approvers.length < mostApprovers && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() =>
            onChange([
              ...approvers,
              {
                key: crypto.randomUUID(),
                person: null,
                role: "Approved by",
                box: null,
              },
            ])
          }
        >
          <PlusIcon />
          Add approver
        </Button>
      )}
    </div>
  )
}
