import { useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  FilePlusIcon,
  HistoryIcon,
  LayoutTemplateIcon,
  type LucideIcon,
} from "lucide-react"

import { RowList } from "@/components/row-list"
import { ChooseMemo, ChooseTemplate } from "@/components/choose-start"
import { Modal, useLeave } from "@/components/modal"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { memosQuery, memoTemplatesQuery, useStartMemo } from "@/lib/memo-api"
import { memoProblem, pathToMemo } from "@/lib/memo-words"
import type { MemoStart } from "../../shared/memos"

type From = MemoStart["from"]

const titles = {
  template: {
    title: "From a template",
    about: "Choose one. You can change everything after that.",
  },
  memo: {
    title: "From a previous memo",
    about: "Choose one of your own, the newest first.",
  },
}

export function StartMemoPage() {
  const [from, setFrom] = useState<From | null>(null)
  // Most people choose one of these two, and then the list is there at once.
  useQuery(memoTemplatesQuery)
  useQuery(memosQuery)
  const { title, about } = from
    ? titles[from]
    : { title: "New memo", about: "How do you want to start?" }

  return (
    <Modal title={title} about={about} parent="/memos">
      {from ? (
        <Choose from={from} onBack={() => setFrom(null)} />
      ) : (
        <Ways onChoose={setFrom} />
      )}
    </Modal>
  )
}

function Ways({ onChoose }: { onChoose: (from: From) => void }) {
  const leave = useLeave()
  return (
    <RowList className="md:gap-3">
      <Way
        icon={LayoutTemplateIcon}
        title="From a template"
        about="For regular memos. Most of it is already filled in."
        onClick={() => onChoose("template")}
      />
      <Way
        icon={HistoryIcon}
        title="From a previous memo"
        about="Copies one of your own memos, to change what is different."
        onClick={() => onChoose("memo")}
      />
      <Way
        icon={FilePlusIcon}
        title="Blank"
        about="Add your own Word file and choose who signs."
        onClick={() => leave("/memos/new")}
      />
    </RowList>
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
  about: ReactNode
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
  const leave = useLeave()
  const { mutate, isPending, error } = useStartMemo()
  const props = {
    isPending,
    problem: memoProblem(error),
    onChoose: (id: string) =>
      mutate(
        { from, id },
        { onSuccess: ({ id }) => leave(pathToMemo(id, "prepare")) }
      ),
    before: (
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Back"
        onClick={onBack}
      >
        <ArrowLeftIcon />
      </Button>
    ),
  }
  return from === "template" ? (
    <ChooseTemplate {...props} />
  ) : (
    <ChooseMemo {...props} />
  )
}
