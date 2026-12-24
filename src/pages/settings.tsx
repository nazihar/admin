import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon, EllipsisIcon } from "lucide-react"
import { Link } from "react-router"

import { CustomFieldsCard } from "@/components/custom-fields-card"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { fieldProblem, listsQuery, Refused, useChangeList } from "@/lib/api"
import { listNames, type ListEntry, type ListName } from "../../shared/lists"

const parts = [
  {
    to: "/settings/leave",
    title: "Leave",
    about: "Leave types, weekend and holidays",
  },
  {
    to: "/settings/attendance",
    title: "Attendance",
    about: "Shifts and working hours",
  },
  {
    to: "/settings/checklists",
    title: "Joining and leaving",
    about: "The usual tasks for each",
  },
  {
    to: "/settings/letters",
    title: "Letters",
    about: "Templates, such as for an appointment letter",
  },
]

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

export function SettingsPage() {
  const { data: lists, error, refetch } = useQuery(listsQuery)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (!lists) {
    return <Skeleton className="h-64 max-w-3xl" aria-label="Loading" />
  }
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {parts.map(({ to, title, about }) => (
        <Item key={to} variant="outline" render={<Link to={to} />}>
          <ItemContent>
            <ItemTitle>{title}</ItemTitle>
            <ItemDescription>{about}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <ChevronRightIcon className="size-4" />
          </ItemActions>
        </Item>
      ))}
      {listNames.map((list) => (
        <ListCard key={list} list={list} entries={lists[list]} />
      ))}
      <CustomFieldsCard />
    </div>
  )
}

function ListCard({ list, entries }: { list: ListName; entries: ListEntry[] }) {
  const { title, one, example } = words[list]
  const add = useChangeList(list)
  const toggle = useChangeList(list)
  const [name, setName] = useState("")
  const [renaming, setRenaming] = useState<ListEntry | null>(null)
  const problem = problemWith(add.error)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    add.mutate({ type: "add", name }, { onSuccess: () => setName("") })
  }

  return (
    <Card role="group" aria-label={title}>
      <CardHeader className="border-b">
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          Switching one off hides it from new choices. Records that use it keep
          it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing here yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 break-words">{entry.name}</span>
                {!entry.active && <Badge variant="secondary">Off</Badge>}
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
                    <DropdownMenuItem onClick={() => setRenaming(entry)}>
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        toggle.mutate({
                          type: "change",
                          id: entry.id,
                          active: !entry.active,
                        })
                      }
                    >
                      {entry.active ? "Switch off" : "Switch on"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
        {toggle.error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {problemWith(toggle.error)}
          </p>
        )}
      </CardContent>
      <CardFooter>
        <form
          className="flex w-full items-end gap-2"
          onSubmit={handleSubmit}
          onChange={() => add.error && add.reset()}
        >
          <FormField id={`new-${list}`} label={`New ${one}`} problem={problem}>
            <Input
              id={`new-${list}`}
              placeholder={example}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={problem !== null}
              maxLength={100}
              autoComplete="off"
              required
            />
          </FormField>
          <Button type="submit" disabled={add.isPending}>
            Add
          </Button>
        </form>
      </CardFooter>

      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
      >
        <DialogContent>
          {renaming && (
            <RenameForm
              list={list}
              entry={renaming}
              close={() => setRenaming(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function RenameForm({
  list,
  entry,
  close,
}: {
  list: ListName
  entry: ListEntry
  close: () => void
}) {
  const { one, example } = words[list]
  const { mutate, error, isPending, reset } = useChangeList(list)
  const problem = problemWith(error)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get("name") ?? "")
    if (name.trim() === entry.name) close()
    else mutate({ type: "change", id: entry.id, name }, { onSuccess: close })
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      <DialogHeader>
        <DialogTitle>Rename {one}</DialogTitle>
        <DialogDescription>
          The new name shows on every record, including past entries.
        </DialogDescription>
      </DialogHeader>
      <FormField id="rename" label="Name" problem={problem}>
        <Input
          id="rename"
          name="name"
          placeholder={example}
          defaultValue={entry.name}
          aria-invalid={problem !== null}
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
          Save name
        </Button>
      </DialogFooter>
    </form>
  )
}
