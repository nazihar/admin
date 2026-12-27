import {
  HighlighterIcon,
  MessageCirclePlusIcon,
  PenIcon,
  type LucideIcon,
} from "lucide-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { MemoReview } from "@/hooks/use-memo-review"
import { markNames } from "@/lib/memo-review"
import type { MemoMarkKind } from "../../shared/memos"

const icons: Record<MemoMarkKind, LucideIcon> = {
  highlight: HighlighterIcon,
  comment: MessageCirclePlusIcon,
  pen: PenIcon,
}

/** Chooses how to mark the page. Pressed once more, it only reads again. */
export function ReviewTools({ review }: { review: MemoReview }) {
  // Selecting words with a finger is hard, so a phone has only the others.
  const hasMouse = useMediaQuery("(any-pointer: fine)")
  const kinds: MemoMarkKind[] = hasMouse
    ? ["highlight", "comment", "pen"]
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
        const Icon = icons[kind]
        return (
          <ToggleGroupItem key={kind} value={kind}>
            <Icon />
            {markNames[kind]}
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}

/** What to do with the tool that is chosen. */
export const toolHelp: Record<MemoMarkKind, string> = {
  highlight: "Select words on the page.",
  comment: "Choose the place on the page.",
  pen: "Draw on the page.",
}
