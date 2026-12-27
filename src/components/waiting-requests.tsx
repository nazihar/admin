import { Link } from "react-router"

import {
  AnswerButtons,
  AnswerDialogs,
  AnswerProblems,
} from "@/components/answer-requests"
import { ViewAll } from "@/components/home-card"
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
import { shownOnHome } from "@/lib/home-lists"
import { approvalPathOf, detailsLineOf, titleOf } from "@/lib/request-words"
import type { RequestSummary } from "../../shared/requests"

/**
 * What waited the longest for this person's answer, with the answer in the list
 * itself. The rest, and answering several at once, is on the page of approvals.
 */
export function WaitingRequests({ requests }: { requests: RequestSummary[] }) {
  const shown = requests.slice(0, shownOnHome)
  const answers = useAnswers(shown)

  return (
    <>
      <ListCard
        title="Waiting for you"
        empty="Nothing is waiting for you"
        action={
          requests.length > 0 && (
            <ViewAll to="/approvals" count={requests.length} />
          )
        }
        before={<AnswerProblems answers={answers} />}
      >
        {shown.map((request) =>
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
            {titleOf(request)}
            <br />
            {detailsLineOf(request)}
          </ItemDescription>
        </ItemContent>
        <ItemActions className="relative z-10 w-full justify-end sm:w-auto">
          <AnswerButtons answers={answers} request={request} />
        </ItemActions>
      </Item>
    </div>
  )
}
