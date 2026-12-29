import { useState } from "react"

import { useApproveRequest } from "@/lib/api"
import type { RequestSummary } from "../../shared/requests"

/** Which details of a record change has to be looked at before the answer. */
export const canAnswerInList = ({ kind }: RequestSummary) =>
  kind !== "profile_change"

/** Answers requests from a list, one at a time. */
export function useAnswers() {
  const { mutate, error, variables, isPending, reset } = useApproveRequest()
  const [refusing, setRefusing] = useState<RequestSummary | null>(null)
  const [isRefusing, setIsRefusing] = useState(false)
  const [approving, setApproving] = useState<RequestSummary | null>(null)
  const [isApproving, setIsApproving] = useState(false)

  return {
    isPending,
    failed: error && variables ? { request: variables, error } : null,
    /** Asks first. */
    approve: (request: RequestSummary) => {
      // Someone closed the question before the last answer was saved.
      if (isPending) return
      reset()
      setApproving(request)
      setIsApproving(true)
    },
    approveNow: () => {
      if (!approving) return
      // Also closes after a refusal, which the list then shows.
      mutate(approving, { onSettled: () => setIsApproving(false) })
    },
    approving,
    isApproving,
    setIsApproving,
    refuse: (request: RequestSummary) => {
      if (isPending) return
      reset()
      setRefusing(request)
      setIsRefusing(true)
    },
    refusing,
    isRefusing,
    setIsRefusing,
  }
}

export type Answers = ReturnType<typeof useAnswers>
