import {
  HighlighterIcon,
  MessageCirclePlusIcon,
  PenIcon,
  type LucideIcon,
} from "lucide-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MemoReview } from "@/hooks/use-memo-review"
import type { MemoMarkKind } from "../../shared/memos"

const tools: Record<MemoMarkKind, { label: string; icon: LucideIcon }> = {
  comment: { label: "Comment", icon: MessageCirclePlusIcon },
  highlight: { label: "Highlight", icon: HighlighterIcon },
  pen: { label: "Draw", icon: PenIcon },
}

/** Chooses how to mark the page. Pressed once more, it only reads again. */
export function ReviewTools({
  review,
  withHighlight = false,
}: {
  review: MemoReview
  /** With a mouse, people just select words. A finger needs a hint. */
  withHighlight?: boolean
}) {
  const kinds: MemoMarkKind[] = withHighlight
    ? ["comment", "highlight", "pen"]
    : ["comment", "pen"]

  return (
    <ToggleGroup
      aria-label="Mark the page"
      variant="outline"
      spacing={0}
      value={review.tool ? [review.tool] : []}
      onValueChange={([chosen]) =>
        review.setTool(kinds.find((kind) => kind === chosen) ?? null)
      }
    >
      {kinds.map((kind) => {
        const { label, icon: Icon } = tools[kind]
        return (
          <ToggleGroupItem key={kind} value={kind}>
            <Icon />
            {label}
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}

/** What to do with the tool that is chosen. */
export const toolHelp: Record<MemoMarkKind, string> = {
  highlight: "Hold a finger on a word, then drag the ends over the others.",
  comment: "Choose the place on the page.",
  pen: "Draw on the page.",
}
