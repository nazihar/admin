import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { EllipsisIcon } from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { EmptyState } from "@/components/empty-state"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { SettingsHeader } from "@/components/settings-header"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  fieldProblem,
  listsQuery,
  Refused,
  useChangeList,
  useIsHr,
} from "@/lib/api"
import { statuses } from "@/lib/status"
import { listNames, type ListEntry, type ListName } from "../../shared/lists"

const words: Record<ListName, { title: string; one: string; example: string }> =
  {
    departments: {
      title: "Departments",
      one: "department",
      example: "Such as Marketing",
    },
    designations: {
      title: "Designations",
      one: "designation",
      example: "Such as Senior Accountant",
    },
    locations: {
      title: "Work locations",
      one: "location",
      example: "Such as Chattogram office",
    },
    equipmentTypes: {
      title: "Equipment types",
      one: "equipment type",
      example: "Such as Headphones",
    },
  }

function problemWith(error: Error | null): string | null {
  if (!error) return null
  if (!(error instanceof Refused)) {
    return "Not saved. Check your connection, then try again."
  }
  return error.code === "name_taken"
    ? "This name is already in the list."
    : (fieldProblem(error, "name", "Enter a name.") ??
        "Not saved. Reload the page, then try again.")
}

export function CompanyListsPage() {
  const { data: lists, error, refetch } = useQuery(listsQuery)
  const isHr = useIsHr()
  // IT changes only what is about equipment.
  const shown = isHr ? listNames : (["equipmentTypes"] as const)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Company lists"
        about="Switching one off hides it from new choices. Records that use it keep it."
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : lists ? (
        <CardColumns>
          {shown.map((list) => (
            <EntriesCard key={list} list={list} entries={lists[list]} />
          ))}
        </CardColumns>
      ) : (
        <Loading className="grid items-start gap-4 @2xl:grid-cols-2">
          {shown.map((list) => (
            <ListSkeleton key={list} title={words[list].title} />
          ))}
        </Loading>
      )}
    </div>
  )
}

function EntriesCard({
  list,
  entries,
}: {
  list: ListName
  entries: ListEntry[]
}) {
  const { title, one } = words[list]
  const toggle = useChangeList(list)
  const [asked, setAsked] = useState<ListEntry>()
  const [isAsking, setIsAsking] = useState(false)
  const stopAsking = () => {
    setIsAsking(false)
    toggle.reset()
  }
  const [naming, setNaming] = useState<ListEntry | "new" | null>(null)
  const addButton = (
    <Button
      variant="outline"
      size="sm"
      aria-label={`Add ${one}`}
      onClick={() => setNaming("new")}
    >
      Add
    </Button>
  )

  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        {entries.length > 0 && <CardAction>{addButton}</CardAction>}
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <EmptyState title="Nothing here yet" action={addButton} />
        ) : (
          <ul className="flex flex-col gap-1">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 break-words">{entry.name}</span>
                <StatusBadge status={entry.active ? "on" : "off"} />
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Change ${entry.name}`}
                      />
                    }
                  >
                    <EllipsisIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setNaming(entry)}>
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setAsked(entry)
                        setIsAsking(true)
                      }}
                    >
                      {entry.active ? "Switch off" : "Switch on"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog
        open={naming !== null}
        onOpenChange={(open) => !open && setNaming(null)}
      >
        <DialogContent>
          {naming && (
            <NameForm
              list={list}
              entry={naming === "new" ? null : naming}
              close={() => setNaming(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      {asked && (
        <AskDialog
          isOpen={isAsking}
          close={stopAsking}
          title={`Switch ${asked.active ? "off" : "on"} ${asked.name}?`}
          yes={asked.active ? "Switch off" : "Switch on"}
          tone={(asked.active ? statuses.disabled : statuses.active).tone}
          problem={problemWith(toggle.error)}
          isPending={toggle.isPending}
          onYes={() =>
            toggle.mutate(
              { type: "change", id: asked.id, active: !asked.active },
              { onSuccess: stopAsking }
            )
          }
        >
          {asked.active
            ? "Nobody can choose it for something new. Records that use it keep it."
            : "People can choose it again."}
        </AskDialog>
      )}
    </Card>
  )
}

function NameForm({
  list,
  entry,
  close,
}: {
  list: ListName
  /** Left out for a new one. */
  entry: ListEntry | null
  close: () => void
}) {
  const { one, example } = words[list]
  const { mutate, error, isPending, reset } = useChangeList(list)
  const problem = problemWith(error)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get("name") ?? "")
    if (name.trim() === entry?.name) return close()
    mutate(
      entry ? { type: "change", id: entry.id, name } : { type: "add", name },
      { onSuccess: close }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      <DialogHeader>
        <DialogTitle>
          {entry ? "Rename" : "New"} {one}
        </DialogTitle>
        {entry && (
          <DialogDescription>
            The new name shows on every record, including past entries.
          </DialogDescription>
        )}
      </DialogHeader>
      <FormField id="name" label="Name" problem={problem}>
        <Input
          id="name"
          name="name"
          placeholder={example}
          defaultValue={entry?.name}
          maxLength={100}
          autoComplete="off"
          required
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {entry ? "Save name" : `Add ${one}`}
        </Button>
      </DialogFooter>
    </Form>
  )
}
