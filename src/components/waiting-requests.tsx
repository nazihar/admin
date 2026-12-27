import { Link } from "react-router"

import {
  AnswerBar,
  AnswerButtons,
  ChooseRequest,
  AnswerDialogs,
} from "@/components/answer-requests"
import { ListCard } from "@/components/list-card"
import { PersonAvatar } from "@/components/person"
import { RequestItem } from "@/components/request-item"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useAnswers, type Answers } from "@/hooks/use-answers"
import { approvalPathOf, detailsOf, titleOf } from "@/lib/request-words"
import type { RequestSummary } from "../../shared/requests"

/** What waits for this person's answer, with the answer in the list itself. */
export function WaitingRequests({ requests }: { requests: RequestSummary[] }) {
  const answers = useAnswers(requests)

  return (
    <>
      <ListCard
        title="Waiting for you"
        empty="Nothing is waiting for you"
        before={<AnswerBar answers={answers} />}
      >
        {requests.map((request) =>
          answers.quick.includes(request) ? (
            <WaitingItem key={request.id} request={request} answers={answers} />
          ) : (
            <RequestItem key={request.id} request={request} />
          )
        )}
      </ListCard>
      <AnswerDialogs answers={answers} />
    </>
  )
}

function WaitingItem({
  request,
  answers,
}: {
  request: RequestSummary
  answers: Answers
}) {
  const { employee } = request

  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        className="relative has-[a:hover]:bg-muted"
      >
        <ChooseRequest answers={answers} request={request} />
        <ItemMedia>
          <PersonAvatar name={employee.fullName} code={employee.code} />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>
            <Link
              to={approvalPathOf(request)}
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
          <AnswerButtons answers={answers} request={request} />
        </ItemActions>
      </Item>
    </div>
  )
}
