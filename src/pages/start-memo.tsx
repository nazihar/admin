import { useState, type ReactNode } from "react"
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  FilePlusIcon,
  HistoryIcon,
  LayoutTemplateIcon,
  SearchIcon,
  type LucideIcon,
} from "lucide-react"
import { useSearchParams } from "react-router"

import { Modal, useLeave } from "@/components/modal"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { memoStatus } from "@/lib/status"
import type { MemoStatus } from "../../shared/memos"

// SKETCH ONLY: made-up templates and memos.
const templates = [
  { name: "Monthly internet bill", signers: "Esha Demo, Ayesha Sample" },
  { name: "Office supplies for the month", signers: "Esha Demo" },
  { name: "Advance for an office visit", signers: "Esha Demo, Ayesha Sample" },
  { name: "Generator fuel and service", signers: "Ayesha Sample" },
  {
    name: "Overtime for the support staff",
    signers: "Esha Demo, Ayesha Sample",
  },
]
const earlier: { subject: string; about: string; status: MemoStatus }[] = [
  {
    subject: "Internet bill for November",
    about: "NZ/MEMO/2026/0021 · 3 Dec",
    status: "approved",
  },
  {
    subject: "Approval to buy two printers",
    about: "NZ/MEMO/2026/0019 · 25 Nov",
    status: "returned",
  },
  {
    subject: "Internet bill for October",
    about: "NZ/MEMO/2026/0014 · 2 Nov",
    status: "approved",
  },
  {
    subject: "New chairs for the meeting room",
    about: "NZ/MEMO/2026/0011 · 18 Oct",
    status: "approved",
  },
]

type From = "template" | "earlier"

export function StartMemoPage() {
  const [address] = useSearchParams()
  const [from, setFrom] = useState(address.get("from") as From | null)
  const [title, about] =
    from === "template"
      ? ["From a template", "Choose one. You can change everything after that."]
      : from === "earlier"
        ? ["From a previous memo", "Choose one of your own, the newest first."]
        : ["New memo", "How do you want to start?"]
  return (
    <Modal title={title} about={about} parent="/memos">
      <Start from={from} setFrom={setFrom} />
    </Modal>
  )
}

function Start({
  from,
  setFrom,
}: {
  from: From | null
  setFrom: (from: From | null) => void
}) {
  const leave = useLeave()
  if (from) return <Choose from={from} onBack={() => setFrom(null)} />
  return (
    <ItemGroup className="gap-3">
      <Way
        icon={LayoutTemplateIcon}
        title="From a template"
        about="For regular memos. Most of it is already filled in."
        onClick={() => setFrom("template")}
      />
      <Way
        icon={HistoryIcon}
        title="From a previous memo"
        about="Copies one of your own memos, to change what is different."
        onClick={() => setFrom("earlier")}
      />
      <Way
        icon={FilePlusIcon}
        title="Blank"
        about="Add your own Word file and choose who signs."
        onClick={() => leave("/memos/new")}
      />
    </ItemGroup>
  )
}

function Way({
  icon: Icon,
  title,
  about,
  onClick,
}: {
  icon: LucideIcon
  title: string
  about: string
  onClick: () => void
}) {
  return (
    <div role="listitem">
      <Item
        variant="outline"
        className="cursor-pointer text-left hover:bg-muted"
        render={<button type="button" onClick={onClick} />}
      >
        <ItemMedia variant="icon">
          <Icon />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>{title}</ItemTitle>
          <ItemDescription>{about}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <ChevronRightIcon className="size-4" />
        </ItemActions>
      </Item>
    </div>
  )
}

function Choose({ from, onBack }: { from: From; onBack: () => void }) {
  const [search, setSearch] = useState("")
  const leave = useLeave()
  const has = (words: string) =>
    words.toLowerCase().includes(search.trim().toLowerCase())
  const rows: { title: string; about: string; badge?: ReactNode }[] =
    from === "template"
      ? templates.map(({ name, signers }) => ({
          title: name,
          about: `Approvers: ${signers}`,
        }))
      : earlier.map(({ subject, about, status }) => ({
          title: subject,
          about,
          badge: <StatusBadge status={memoStatus[status]} />,
        }))
  const label = from === "template" ? "Search templates" : "Search your memos"
  return (
    <>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Back"
          onClick={onBack}
        >
          <ArrowLeftIcon />
        </Button>
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label={label}
            placeholder={label}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      </div>
      <ItemGroup className="gap-2">
        {rows
          .filter(({ title, about }) => has(`${title} ${about}`))
          .map(({ title, about, badge }) => (
            <div role="listitem" key={title}>
              <Item
                variant="outline"
                size="sm"
                className="cursor-pointer text-left hover:bg-muted"
                render={
                  <button type="button" onClick={() => leave("/memos/new")} />
                }
              >
                <ItemContent>
                  <ItemTitle>{title}</ItemTitle>
                  <ItemDescription>{about}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  {badge ?? <ChevronRightIcon className="size-4" />}
                </ItemActions>
              </Item>
            </div>
          ))}
      </ItemGroup>
    </>
  )
}
