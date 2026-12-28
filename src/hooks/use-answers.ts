import { useState } from "react"

import { useApproveRequests } from "@/lib/api"
import type { RequestSummary } from "../../shared/requests"

/** Which details of a record change has to be looked at before the answer. */
const canAnswerInList = ({ kind }: RequestSummary) => kind !== "profile_change"

/** Answers requests from a list: one at a time, or the chosen ones at once. */
export function useAnswers(requests: RequestSummary[]) {
  const { mutate, data, isPending, reset } = useApproveRequests()
  const [chosenIds, setChosenIds] = useState<string[]>([])
  const [refusing, setRefusing] = useState<RequestSummary | null>(null)
  const [isRefusing, setIsRefusing] = useState(false)
  const [approving, setApproving] = useState<RequestSummary[]>([])
  const [isApproving, setIsApproving] = useState(false)

  const quick = requests.filter(canAnswerInList)
  const chosen = quick.filter(({ id }) => chosenIds.includes(id))

  return {
    /** Those that need no closer look. */
    quick,
    chosen,
    isPending,
    failed: data ?? [],
    choose: (id: string, isChosen: boolean) =>
      setChosenIds((earlier) =>
        isChosen ? [...earlier, id] : earlier.filter((one) => one !== id)
      ),
    chooseAll: (isChosen: boolean) =>
      setChosenIds(isChosen ? quick.map(({ id }) => id) : []),
    /** Asks first. */
    approve: (which: RequestSummary[]) => {
      // Someone closed the question before the last answer was saved.
      if (isPending) return
      reset()
      setApproving(which)
      setIsApproving(true)
    },
    approveNow: () =>
      mutate(approving, {
        onSuccess: (failed) => {
          setIsApproving(false)
          setChosenIds((earlier) =>
            earlier.filter(
              (id) =>
                failed.some(({ request }) => request.id === id) ||
                !approving.some((request) => request.id === id)
            )
          )
        },
      }),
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
