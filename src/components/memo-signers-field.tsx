import { useState } from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  EllipsisIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UserRoundIcon,
} from "lucide-react"

import { FormField } from "@/components/form-field"
import { PersonAvatar } from "@/components/person"
import { SearchSelect } from "@/components/search-select"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FieldError } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { isPlaced, type Signer } from "@/lib/memo-draft"
import { awayWords } from "@/lib/memo-words"
import { cn } from "@/lib/utils"
import { memoRoles, mostApprovers, type MemoPerson } from "../../shared/memos"

/**
 * Everyone who signs, in their order. The initiator comes first. Each row says
 * whether they have a place on the page yet.
 */
export function MemoSignersField({
  signers,
  people,
  pages,
  active,
  placeWords,
  onAdd,
  onChange,
  onMove,
  onRemove,
  onPlace,
  onRepeat,
  problem,
  isTemplate = false,
}: {
  signers: Signer[]
  people: MemoPerson[]
  /** How many the PDF has, or null without one. */
  pages: number | null
  /** The one whose place the next click on a page chooses. */
  active: string | null
  /** Such as "Click the page". */
  placeWords: string
  onAdd: (person: string, role: string) => void
  onChange: (key: string, person: string, role: string) => void
  onMove: (key: string, by: 1 | -1) => void
  onRemove: (key: string) => void
  onPlace: (key: string) => void
  /** Adds the same people as last time. Left out if there are none. */
  onRepeat?: () => void
  problem?: string | null
  /** Then whoever writes the memo later signs first. */
  isTemplate?: boolean
}) {
  /** The one that someone changes, or "new". */
  const [open, setOpen] = useState<string | null>(null)
  const close = () => setOpen(null)
  const others = (except?: string) =>
    people.filter(
      ({ code }) =>
        code === except || !signers.some(({ person }) => person === code)
    )
  const count = signers.length - 1

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ol aria-label="Who signs" className="flex flex-col divide-y">
        {signers.map((signer, index) => {
          const { key, person, name, role, isOwn, isGone } = signer
          const away = people.find(({ code }) => code === person)?.awayUntil
          const isThere = pages !== null && isPlaced(signer, pages)
          if (open === key) {
            return (
              <li key={key} className="py-3">
                <SignerForm
                  people={isOwn ? null : others(person)}
                  person={isGone ? null : person}
                  role={role}
                  send="Save"
                  onSend={(next, role) => {
                    onChange(key, isOwn ? person : next, role)
                    close()
                  }}
                  onClose={close}
                />
              </li>
            )
          }
          return (
            <li key={key} className="flex items-center gap-2.5 py-2.5">
              <span className="w-3 shrink-0 text-muted-foreground tabular-nums">
                {index + 1}
              </span>
              {isOwn && isTemplate ? (
                <Avatar aria-hidden="true">
                  <AvatarFallback>
                    <UserRoundIcon className="size-4" />
                  </AvatarFallback>
                </Avatar>
              ) : (
                <PersonAvatar name={name} code={person} />
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="break-words">
                  {isOwn && isTemplate ? "Whoever writes the memo" : name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {isOwn && !isTemplate ? `You · ${role}` : role}
                </span>
                {away && (
                  <span className="text-xs text-muted-foreground">
                    {awayWords(away)}. The memo waits until then.
                  </span>
                )}
                {isGone && (
                  <span className="text-xs text-destructive">
                    Can't answer anymore. Choose someone else.
                  </span>
                )}
              </div>
              {isThere ? (
                <span className="flex shrink-0 items-center gap-1 text-xs text-green-700 dark:text-green-400">
                  <CheckIcon className="size-3.5" />
                  Page {signer.box?.page}
                </span>
              ) : (
                pages !== null &&
                !isGone && (
                  <button
                    type="button"
                    className={cn(
                      "shrink-0 text-xs text-amber-700 underline-offset-4 hover:underline dark:text-amber-400",
                      key === active && "font-medium"
                    )}
                    onClick={() => onPlace(key)}
                  >
                    {placeWords}
                  </button>
                )
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Change ${name}`}
                    />
                  }
                >
                  <EllipsisIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => setOpen(key)}>
                    <PencilIcon />
                    {!isOwn
                      ? "Change person or role"
                      : isTemplate
                        ? "Change role"
                        : "Change your role"}
                  </DropdownMenuItem>
                  {index > 1 && (
                    <DropdownMenuItem onClick={() => onMove(key, -1)}>
                      <ArrowUpIcon />
                      Move up
                    </DropdownMenuItem>
                  )}
                  {!isOwn && index < count && (
                    <DropdownMenuItem onClick={() => onMove(key, 1)}>
                      <ArrowDownIcon />
                      Move down
                    </DropdownMenuItem>
                  )}
                  {isThere && (
                    <DropdownMenuItem onClick={() => onPlace(key)}>
                      <MapPinIcon />
                      Place again
                    </DropdownMenuItem>
                  )}
                  {!isOwn && (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onRemove(key)}
                    >
                      <Trash2Icon />
                      Remove
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          )
        })}
      </ol>
      {open === "new" ? (
        <div className="border-t pt-3">
          <SignerForm
            people={others()}
            person={null}
            role="Approved by"
            send="Add"
            onSend={(person, role) => {
              onAdd(person, role)
              close()
            }}
            onClose={close}
          />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {count < mostApprovers && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen("new")}
            >
              <PlusIcon />
              Add approver
            </Button>
          )}
          {onRepeat && (
            <Button type="button" variant="outline" onClick={onRepeat}>
              Same people as last time
            </Button>
          )}
        </div>
      )}
      {problem && open !== "new" && <FieldError>{problem}</FieldError>}
    </div>
  )
}

/** Chooses one person and what they sign as. */
function SignerForm({
  people,
  person: before,
  role: roleBefore,
  send,
  onSend,
  onClose,
}: {
  /** Left out for the initiator, who only changes the role. */
  people: MemoPerson[] | null
  person: string | null
  role: string
  send: string
  onSend: (person: string, role: string) => void
  onClose: () => void
}) {
  const [person, setPerson] = useState(before)
  const [role, setRole] = useState(roleBefore)
  const [isMissing, setIsMissing] = useState(false)
  const away = people?.find(({ code }) => code === person)?.awayUntil

  return (
    <div role="group" aria-label={`${send} who signs`} className="grid gap-3">
      {people && (
        <FormField
          id="signer"
          label="Approver"
          help={
            away ? `${awayWords(away)}. The memo waits until then.` : undefined
          }
          problem={isMissing && !person ? "Choose someone." : null}
        >
          <SearchSelect
            id="signer"
            placeholder="Search employees"
            people
            options={people.map(({ code, fullName }) => ({
              value: code,
              label: fullName,
              detail: code,
            }))}
            defaultValue={before}
            onChange={setPerson}
          />
        </FormField>
      )}
      <FormField id="signer-role" label="Role">
        <Select
          items={memoRoles.map((one) => ({ value: one, label: one }))}
          value={role}
          onValueChange={(next) => next && setRole(next)}
        >
          <SelectTrigger id="signer-role" className="w-full">
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {memoRoles.map((one) => (
              <SelectItem key={one} value={one}>
                {one}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={() => {
            if (people && !person) setIsMissing(true)
            else onSend(person ?? "", role)
          }}
        >
          {send}
        </Button>
      </div>
    </div>
  )
}
