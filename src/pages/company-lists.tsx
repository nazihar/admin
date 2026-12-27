import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { EllipsisIcon, PlusIcon, SearchIcon } from "lucide-react"
import { useSearchParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { DataTable } from "@/components/data-table"
import { ResetFilters } from "@/components/empty-state"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  fieldProblem,
  listsQuery,
  Refused,
  useChangeList,
  useIsHr,
} from "@/lib/api"
import { statuses } from "@/lib/status"
import {
  listNames,
  type ListEntry,
  type ListName,
  type Lists,
} from "../../shared/lists"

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
  const shown: readonly ListName[] = isHr ? listNames : ["equipmentTypes"]
  const [address, setAddress] = useSearchParams()
  const list = shown.find((name) => name === address.get("list")) ?? shown[0]
  const open = (name: ListName) =>
    setAddress(name === shown[0] ? {} : { list: name }, { replace: true })
  const [naming, setNaming] = useState<ListEntry | "new" | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Company lists"
        about="Switching one off hides it from new choices. Records that use it keep it."
        actions={
          !error && (
            <Button onClick={() => setNaming("new")}>
              <PlusIcon />
              Add {words[list].one}
            </Button>
          )
        }
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <Tabs value={list} onValueChange={open} className="gap-4">
          {shown.length > 1 && (
            <ListChoice lists={lists} shown={shown} list={list} open={open} />
          )}
          <TabsContent value={list} className="flex flex-col gap-4">
            {/* Each list starts with an empty search. */}
            <Entries
              key={list}
              list={list}
              entries={lists?.[list]}
              setNaming={setNaming}
            />
          </TabsContent>
        </Tabs>
      )}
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
    </div>
  )
}

/** Tabs, or a select on a phone, where the names don't fit next to each other. */
function ListChoice({
  lists,
  shown,
  list,
  open,
}: {
  lists: Lists | undefined
  shown: readonly ListName[]
  list: ListName
  open: (list: ListName) => void
}) {
  return (
    <>
      <Select
        items={shown.map((name) => ({ value: name, label: words[name].title }))}
        value={list}
        onValueChange={(name) => name && open(name)}
      >
        <SelectTrigger aria-label="List" className="w-full md:hidden">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {shown.map((name) => (
            <SelectItem key={name} value={name}>
              {words[name].title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <TabsList aria-label="List" className="hidden md:inline-flex">
        {shown.map((name) => (
          <TabsTrigger key={name} value={name}>
            {words[name].title}
            {lists && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {lists[name].length}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </>
  )
}

function Entries({
  list,
  entries,
  setNaming,
}: {
  list: ListName
  /** Left out while they load. */
  entries: ListEntry[] | undefined
  setNaming: (entry: ListEntry | "new") => void
}) {
  const { title, one } = words[list]
  const [search, setSearch] = useState("")
  const toggle = useChangeList(list)
  const [asked, setAsked] = useState<ListEntry>()
  const [isAsking, setIsAsking] = useState(false)
  const stopAsking = () => {
    setIsAsking(false)
    toggle.reset()
  }
  const wanted = search.trim().toLowerCase()

  const statusOf = ({ active }: ListEntry) => (
    <StatusBadge status={active ? "on" : "off"} />
  )
  const menuOf = (entry: ListEntry) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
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
  )

  return (
    <>
      <InputGroup className="sm:max-w-xs">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label={`Search ${title.toLowerCase()}`}
          placeholder={`Name of the ${one}`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </InputGroup>
      <DataTable
        label={title}
        columns={[
          {
            title: "Name",
            isLong: true,
            cell: ({ name }) => (
              <span className="font-medium break-words">{name}</span>
            ),
          },
          { title: "Status", cell: statusOf },
          { title: "Actions", cell: menuOf },
        ]}
        rows={entries?.filter(({ name }) =>
          name.toLowerCase().includes(wanted)
        )}
        keyOf={({ id }) => id}
        linkTo={() => null}
        card={(entry) => (
          <RowCard
            title={entry.name}
            badge={
              <>
                {statusOf(entry)}
                {menuOf(entry)}
              </>
            }
          />
        )}
        empty={
          entries?.length === 0
            ? {
                title: "Nothing here yet",
                action: (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setNaming("new")}
                  >
                    Add {one}
                  </Button>
                ),
              }
            : {
                title: "Nothing matches",
                action: <ResetFilters onReset={() => setSearch("")} />,
              }
        }
      />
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
    </>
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
