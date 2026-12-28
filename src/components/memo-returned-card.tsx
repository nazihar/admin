import { LinkedText } from "@/components/linked-text"
import { PersonAvatar } from "@/components/person"
import { MarkNumber } from "@/components/review-entry"
import { Card, CardContent } from "@/components/ui/card"
import { formatDay } from "@/lib/format"
import { markNames } from "@/lib/memo-review"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { MemoMark, MemoStep } from "../../shared/memos"

/** Who returned the last version, and what everyone wants changed. */
export function MemoReturnedCard({
  step: { person, answeredAt, reason },
  marks,
  chosen,
  onGoTo,
}: {
  step: MemoStep
  /** What is still open on the last version. */
  marks: MemoMark[]
  chosen: string | null
  onGoTo: (mark: MemoMark) => void
}) {
  return (
    <Card
      role="group"
      aria-label={`${person.fullName} returned it`}
      className={cn("border ring-0", alertTones.amber)}
    >
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <PersonAvatar name={person.fullName} code={person.code} />
          <div className="flex min-w-0 flex-col">
            <h2 className="font-medium break-words">
              {person.fullName} returned it
            </h2>
            {answeredAt && (
              <span className="text-xs opacity-80">
                {formatDay(answeredAt)}
              </span>
            )}
          </div>
        </div>
        {reason && <LinkedText text={reason} />}
        {marks.length > 0 && (
          <ol
            aria-label="Open comments"
            className="flex flex-col gap-1 border-t border-current/20 pt-2"
          >
            {marks.map((mark) => (
              <li key={mark.id}>
                <button
                  type="button"
                  aria-pressed={mark.id === chosen}
                  className="flex w-full items-start gap-2 rounded-md py-1 text-left underline-offset-4 hover:underline aria-pressed:font-medium"
                  onClick={() => onGoTo(mark)}
                >
                  <MarkNumber mark={mark} />
                  <span className="min-w-0 break-words">
                    {mark.text ?? markNames[mark.shape.kind]}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
