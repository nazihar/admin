import { useState } from "react"
import { PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { DataTable, type Column } from "@/components/data-table"
import { ListCount } from "@/components/list-count"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { TableBar } from "@/components/table-bar"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { badgeTones } from "@/lib/status"
import { cn } from "@/lib/utils"

// SKETCH ONLY: made-up templates.
type MemoTemplate = {
  name: string
  approvers: { name: string; code: string }[]
  changed: string
  /** An approver left, so the next writer has to choose someone else. */
  needsOther?: true
}
const esha = { name: "Esha Demo", code: "NZ-5" }
const ayesha = { name: "Ayesha Sample", code: "NZ-1" }
const gita = { name: "Gita Mockup", code: "NZ-7" }
const templates: MemoTemplate[] = [
  {
    name: "Advance for an office visit",
    approvers: [esha, ayesha],
    changed: "12 Dec 2026",
  },
  {
    name: "Generator fuel and service",
    approvers: [gita, ayesha],
    changed: "2 Nov 2026",
    needsOther: true,
  },
  {
    name: "Monthly internet bill",
    approvers: [esha, ayesha],
    changed: "28 Dec 2026",
  },
  {
    name: "Office supplies for the month",
    approvers: [esha],
    changed: "28 Dec 2026",
  },
  {
    name: "Overtime for the support staff",
    approvers: [esha, ayesha],
    changed: "15 Dec 2026",
  },
]

const needsOther = (
  <Badge className={badgeTones.amber}>An approver has left</Badge>
)

const columns: Column<MemoTemplate>[] = [
  { title: "Template", isLink: true, cell: ({ name }) => name },
  {
    title: "Approvers",
    cell: ({ approvers, needsOther: isOpen }) => (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {approvers.map((one) => (
          <PersonName key={one.code} {...one} />
        ))}
        {isOpen && needsOther}
      </div>
    ),
  },
  { title: "Last change", from: "medium", cell: ({ changed }) => changed },
]

const newTemplate = (
  <Link to="/settings/memos/new" className={cn(buttonVariants())}>
    <PlusIcon />
    New template
  </Link>
)

/** Memos that come back, ready to start a new one from. */
export function MemoTemplatesPage() {
  const [search, setSearch] = useState("")
  const isEmpty = localStorage.getItem("sketch") === "empty"
  const all = isEmpty ? [] : templates
  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        page="Memo templates"
        about={<ListCount count={all.length} one="template" many="templates" />}
        actions={newTemplate}
      />
      {!isEmpty && (
        <TableBar
          search={{
            label: "Search templates",
            placeholder: "Template or approver",
            value: search,
            onChange: setSearch,
          }}
        />
      )}
      <DataTable
        label="Memo templates"
        columns={columns}
        rows={all.filter(({ name, approvers }) =>
          [name, ...approvers.map((one) => one.name)]
            .join(" ")
            .toLowerCase()
            .includes(search.toLowerCase())
        )}
        keyOf={({ name }) => name}
        linkTo={() => "/settings/memos/one"}
        card={(template) => (
          <RowCard
            title={template.name}
            to="/settings/memos/one"
            description={
              <>
                {template.approvers.map(({ name }) => name).join(", ")}
                {template.needsOther && (
                  <span className="mt-1 block">{needsOther}</span>
                )}
              </>
            }
          />
        )}
        empty={{
          title: "No memo templates yet",
          help: "A template is a memo that is ready to use again, with its document, approvers and signature places. Everyone can start a new memo from it.",
          action: (
            <Link
              to="/settings/memos/new"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
            >
              New template
            </Link>
          ),
        }}
      />
    </div>
  )
}
