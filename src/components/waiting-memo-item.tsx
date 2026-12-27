import { PersonItem } from "@/components/person-item"
import { StatusBadge } from "@/components/status-badge"
import { pathToOpen, whyMemoWaits } from "@/lib/memo-words"
import { memoStatus } from "@/lib/status"
import type { MemoSummary } from "../../shared/memos"

/** A memo under the bell or on the home page, and why it is there. */
export function WaitingMemoItem({ memo }: { memo: MemoSummary }) {
  return (
    <PersonItem
      name={memo.initiator.fullName}
      code={memo.initiator.code}
      to={pathToOpen(memo)}
      description={
        <>
          {memo.subject}
          <br />
          {whyMemoWaits(memo)}
        </>
      }
      badge={<StatusBadge status={memoStatus[memo.status]} />}
    />
  )
}
