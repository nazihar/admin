import { useState } from "react"
import { CheckIcon, XIcon } from "lucide-react"
import { Link } from "react-router"

import { ListCard } from "@/components/list-card"
import { PersonAvatar } from "@/components/person"
import { RefuseDialog } from "@/components/refuse-dialog"
import { RequestItem } from "@/components/request-item"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useApproveRequests } from "@/lib/api"
import { answerProblem, detailsOf, titleOf } from "@/lib/request-words"
import { buttonTones, statuses } from "@/lib/status"
import type { RequestSummary } from "../../shared/requests"

/** The list says all that matters, except which details of a record change. */
const canAnswerHere = ({ kind }: RequestSummary) => kind !== "profile_change"

/** What waits for this person's answer, with the answer in the list itself. */
export function WaitingRequests({ requests }: { requests: RequestSummary[] }) {
  const { mutate, data: failed, isPending, reset } = useApproveRequests()
  const [chosenIds, setChosenIds] = useState<string[]>([])
  const [refusing, setRefusing] = useState<RequestSummary | null>(null)
  const [isRefusing, setIsRefusing] = useState(false)

  const quick = requests.filter(canAnswerHere)
  const chosen = quick.filter(({ id }) => chosenIds.includes(id))
  const approve = (which: RequestSummary[]) =>
    mutate(which, {
      onSuccess: (failed) =>
        setChosenIds((earlier) =>
          earlier.filter(
            (id) =>
              failed.some(({ request }) => request.id === id) ||
              !which.some((request) => request.id === id)
          )
        ),
    })

  return (
    <>
      <ListCard
        title="Waiting for you"
        empty="Nothing is waiting for you."
        before={
          <>
            {quick.length > 1 && (
              <div className="flex min-h-8 items-center gap-2">
                <Field orientation="horizontal" className="px-3">
                  <Checkbox
                    id="all-requests"
                    checked={chosen.length === quick.length}
                    onCheckedChange={(checked) =>
                      setChosenIds(checked ? quick.map(({ id }) => id) : [])
                    }
                  />
                  <FieldLabel htmlFor="all-requests">Choose all</FieldLabel>
                </Field>
                {chosen.length > 0 && (
                  <Button
                    size="sm"
                    className={buttonTones[statuses.approved.tone]}
                    disabled={isPending}
                    onClick={() => approve(chosen)}
                  >
                    <CheckIcon />
                    Approve {chosen.length}
                  </Button>
                )}
              </div>
            )}
            {failed && failed.length > 0 && (
              <ul role="alert" className="text-sm text-destructive">
                {failed.map(({ request, error }) => (
                  <li key={request.id}>
                    {request.employee.fullName}: {answerProblem(error)}
                  </li>
                ))}
              </ul>
            )}
          </>
        }
      >
        {requests.map((request) =>
          canAnswerHere(request) ? (
            <WaitingItem
              key={request.id}
              request={request}
              isPending={isPending}
              isChosen={quick.length > 1 ? chosen.includes(request) : null}
              onChosenChange={(isChosen) =>
                setChosenIds((earlier) =>
                  isChosen
                    ? [...earlier, request.id]
                    : earlier.filter((id) => id !== request.id)
                )
              }
              approve={() => approve([request])}
              refuse={() => {
                reset()
                setRefusing(request)
                setIsRefusing(true)
              }}
            />
          ) : (
            <RequestItem key={request.id} request={request} />
          )
        )}
      </ListCard>
      {refusing && (
        <RefuseDialog
          key={refusing.id}
          request={refusing}
          isOpen={isRefusing}
          onOpenChange={setIsRefusing}
        />
      )}
    </>
  )
}

function WaitingItem({
  request,
  isPending,
  isChosen,
  onChosenChange,
  approve,
  refuse,
}: {
  request: RequestSummary
  isPending: boolean
  /** Empty when there is nothing to choose from. */
  isChosen: boolean | null
  onChosenChange: (isChosen: boolean) => void
  approve: () => void
  refuse: () => void
}) {
  const { id, employee } = request
  const words = `${employee.fullName}, ${titleOf(request)}, ${detailsOf(request)}`

  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        className="relative has-[a:hover]:bg-muted"
      >
        {isChosen !== null && (
          <Checkbox
            className="z-10"
            aria-label={`Choose ${words}`}
            checked={isChosen}
            onCheckedChange={onChosenChange}
          />
        )}
        <ItemMedia>
          <PersonAvatar name={employee.fullName} code={employee.code} />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>
            <Link
              to={`/approvals/${id}`}
              className="after:absolute after:inset-0"
            >
              {employee.fullName}
            </Link>
          </ItemTitle>
          <ItemDescription className="line-clamp-none">
            {titleOf(request)}, {detailsOf(request)}
          </ItemDescription>
        </ItemContent>
        <ItemActions className="relative z-10 w-full justify-end sm:w-auto">
          <Button
            size="sm"
            className={buttonTones[statuses.refused.tone]}
            aria-label={`Refuse ${words}`}
            disabled={isPending}
            onClick={refuse}
          >
            <XIcon />
            Refuse
          </Button>
          <Button
            size="sm"
            className={buttonTones[statuses.approved.tone]}
            aria-label={`Approve ${words}`}
            disabled={isPending}
            onClick={approve}
          >
            <CheckIcon />
            Approve
          </Button>
        </ItemActions>
      </Item>
    </div>
  )
}
