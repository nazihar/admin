import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormButtons } from "@/components/form-footer"
import { PaperForm } from "@/components/memo-paper"
import { MemoSigners } from "@/components/memo-signers"
import { MarkNumber } from "@/components/review-entry"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PeopleSelect } from "@/components/people-select"
import { SearchSelect } from "@/components/search-select"
import { SignForm } from "@/components/sign-form"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { WaitingButton } from "@/components/waiting-button"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Textarea } from "@/components/ui/textarea"
import { employeesQuery, fieldProblem, Refused } from "@/lib/api"
import {
  memoMarksQuery,
  memoPeopleQuery,
  memoQuery,
  useChangeMemo,
  useChangeMemoCopies,
  useSavePaper,
} from "@/lib/memo-api"
import { countOpen, markNames } from "@/lib/memo-review"
import {
  awayWords,
  latestOf,
  memoProblem,
  openWords,
  pathAfter,
  pathToMemo,
} from "@/lib/memo-words"
import { alertTones, buttonTones } from "@/lib/status"
import { longestNote, type MemoDetails } from "../../shared/memos"

/**
 * A drawer over a memo. While it saves, the memo already loads again and may
 * not allow the same step anymore, which is no problem then.
 */
function MemoDrawer({
  title,
  parent,
  isAllowed,
  change,
  children,
}: {
  title: string
  parent: string
  isAllowed: (memo: MemoDetails) => boolean
  change: { isPending: boolean; isSuccess: boolean }
  children: (memo: MemoDetails) => ReactNode
}) {
  const { id = "" } = useParams()
  const { data: memo, error: loadError, refetch } = useQuery(memoQuery(id))
  const isSaving = change.isPending || change.isSuccess
  const error =
    loadError ??
    (memo && !isSaving && !isAllowed(memo)
      ? new Refused({ error: "not_allowed" })
      : null)

  return (
    <Modal title={title} about={memo?.subject} parent={parent}>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : memo ? (
        children(memo)
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </Modal>
  )
}

/** Over the page where the initiator prepares the memo. */
export function PublishMemoPage() {
  const { id = "" } = useParams()
  const backTo = pathToMemo(id, "prepare")
  const change = useChangeMemo(id)
  const memo = useQuery(memoQuery(id)).data

  return (
    <MemoDrawer
      title={
        !memo || memo.versions[0].kind === "sign"
          ? "Sign and publish"
          : "Publish"
      }
      parent={backTo}
      isAllowed={({ canPrepare }) => canPrepare}
      change={change}
    >
      {(memo) => <PublishForm memo={memo} change={change} backTo={backTo} />}
    </MemoDrawer>
  )
}

type Change = ReturnType<typeof useChangeMemo>

const missingWords: Record<string, string> = {
  subject: "the subject",
  word: "the Word file",
  pdf: "the PDF",
  note: "what changed",
  approvers: "approvers who can answer",
  boxes: "a place for every signature",
}

function PublishForm({
  memo,
  change: { mutate, error, isPending, reset },
  backTo,
}: {
  memo: MemoDetails
  change: Change
  backTo: string
}) {
  const leave = useLeave()
  const { data: marks } = useQuery({
    ...memoMarksQuery(memo.id),
    enabled: memo.canReview,
  })
  const open = countOpen(marks)
  const missing =
    error instanceof Refused
      ? error.fields.flatMap((field) => missingWords[field] ?? [])
      : []

  const { steps, kind } = memo.versions[0]
  const isSigned = kind === "sign"
  const publish = (password?: string) =>
    mutate(
      { type: "publish", password },
      { onSuccess: () => leave(pathAfter(memo.id, "published")) }
    )
  const problem = missing.length > 0 ? null : error
  const about = (
    <>
      <MemoSigners steps={steps}>
        {({ awayUntil }, index) =>
          [
            index === 0
              ? `You ${isSigned ? "sign" : "publish it"} now`
              : index === 1
                ? "Gets an email at once"
                : `After ${steps[index - 1].person.fullName}`,
            awayUntil && awayWords(awayUntil).toLowerCase(),
          ]
            .filter(Boolean)
            .join(", ")
        }
      </MemoSigners>
      <p className="text-sm text-muted-foreground">
        {kind === "approve" && "Everyone presses Approve, and nobody signs. "}
        {kind === "paper" &&
          "Once everyone approved it, you get an email. Then you print it, everyone signs on paper, and you add the scan. "}
        After this nobody can change the memo. An approver can still return it
        to you.
        {open > 0 &&
          ` ${openWords(open)} from the last version, which is no problem.`}
      </p>
    </>
  )

  return (
    <>
      {isSigned ? (
        <SignForm
          label="Sign and publish"
          error={problem}
          isPending={isPending}
          onSign={publish}
          onChange={() => error && reset()}
          cancelTo={backTo}
        >
          {about}
        </SignForm>
      ) : (
        <Form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            publish()
          }}
        >
          {about}
          <FormButtons
            problem={memoProblem(problem)}
            cancelTo={backTo}
            cancelLabel="Back to the memo"
          >
            <WaitingButton
              type="submit"
              className={buttonTones.green}
              isWaiting={isPending}
            >
              Publish
            </WaitingButton>
          </FormButtons>
        </Form>
      )}
      {missing.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          Still missing: {missing.join(", ")}. Go back and add it.
        </p>
      )}
    </>
  )
}

export function SignMemoPage() {
  const { id = "" } = useParams()
  const change = useChangeMemo(id)

  return (
    <MemoDrawer
      title="Sign this memo"
      parent={pathToMemo(id)}
      isAllowed={({ isMyTurn, kind }) => isMyTurn && kind === "sign"}
      change={change}
    >
      {(memo) => <SignMemo memo={memo} change={change} />}
    </MemoDrawer>
  )
}

function SignMemo({
  memo,
  change: { mutate, error, isPending, reset },
}: {
  memo: MemoDetails
  change: Change
}) {
  const leave = useLeave()
  const backTo = pathToMemo(memo.id)
  // What they read stays what they sign, also if the memo changes meanwhile.
  const [version] = useState(latestOf(memo))
  const open = countOpen(useQuery(memoMarksQuery(memo.id)).data)
  if (!version) return null
  const own = version.steps.find(({ status }) => status === "waiting")
  const isLast = own === version.steps.at(-1)

  return (
    <SignForm
      label="Sign"
      error={error}
      isPending={isPending}
      onSign={(password) =>
        mutate(
          { type: "sign", version: version.id, password },
          { onSuccess: () => leave(pathAfter(memo.id, "signed")) }
        )
      }
      onChange={() => error && reset()}
      cancelTo={backTo}
    >
      <MemoSigners steps={version.steps}>
        {(step, index) =>
          step === own
            ? isLast
              ? "You sign now, as the last one"
              : "You sign now"
            : step.status === "signed"
              ? "Signed"
              : own && step.position === own.position + 1
                ? "Gets an email after you"
                : `After ${version.steps[index - 1].person.fullName}`
        }
      </MemoSigners>
      <p className="text-sm text-muted-foreground">
        {isLast
          ? "Your signature approves the memo, and it can't be taken back."
          : "Your signature can't be taken back."}
      </p>
      {open > 0 && (
        <Alert role="note" className={alertTones.amber}>
          <AlertTitle className="font-normal">
            {openWords(open)}. You can sign anyway.{" "}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => leave(`${backTo}?review`)}
            >
              Show {open === 1 ? "it" : "them"}
            </button>
          </AlertTitle>
        </Alert>
      )}
    </SignForm>
  )
}

export function ReturnMemoPage() {
  const { id = "" } = useParams()
  const change = useChangeMemo(id)

  return (
    <MemoDrawer
      title="Return this memo"
      parent={pathToMemo(id)}
      isAllowed={({ isMyTurn }) => isMyTurn}
      change={change}
    >
      {(memo) => <ReturnForm memo={memo} change={change} />}
    </MemoDrawer>
  )
}

function ReturnForm({
  memo,
  change: { mutate, error, isPending, reset },
}: {
  memo: MemoDetails
  change: Change
}) {
  const leave = useLeave()
  const backTo = pathToMemo(memo.id)
  const [version] = useState(latestOf(memo))
  const [reason, setReason] = useState("")
  const marks = useQuery(memoMarksQuery(memo.id))

  if (marks.error) {
    return <LoadProblem error={marks.error} retry={marks.refetch} />
  }
  if (!marks.data || !version) {
    return (
      <Loading>
        <FormSkeleton fields={1} />
      </Loading>
    )
  }
  const own = marks.data.filter(
    (mark) =>
      mark.isMine &&
      mark.isShared &&
      !mark.resolved &&
      mark.version === version.version
  )
  // What they wrote on the pages can be all there is to say.
  const isSaid = own.some(({ text }) => text)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!version) return
    mutate(
      { type: "return", version: version.id, reason: reason.trim() || null },
      { onSuccess: () => leave(pathAfter(memo.id, "returned")) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      {own.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Your comments go back with it</h3>
          <ol
            aria-label="Your comments"
            className="flex flex-col divide-y rounded-lg border px-3 text-sm"
          >
            {own.map((mark) => (
              <li key={mark.id} className="flex items-start gap-2 py-2.5">
                <MarkNumber mark={mark} />
                <span className="line-clamp-3 min-w-0 break-words">
                  {mark.text ?? markNames[mark.shape.kind]}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <FormField
        id="reason"
        label={isSaid ? "Anything to add? (optional)" : "Reason"}
        help={`${memo.initiator.fullName} gets an email and prepares version ${version.version + 1}. Then everyone signs again.`}
        problem={fieldProblem(error, "reason", "Say what needs to change.")}
      >
        <Textarea
          id="reason"
          placeholder="What needs to change"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={longestNote}
          required={!isSaid}
        />
      </FormField>
      <FormButtons
        problem={memoProblem(error)}
        cancelTo={backTo}
        cancelLabel="Back to the memo"
      >
        <WaitingButton
          type="submit"
          className={buttonTones.orange}
          isWaiting={isPending}
        >
          Return memo
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}

export function ReplaceApproverPage() {
  const { id = "", step: stepId } = useParams()
  const change = useChangeMemo(id)
  const isSigned = useQuery(memoQuery(id)).data?.kind === "sign"

  return (
    <MemoDrawer
      title={isSigned ? "Someone else signs" : "Someone else approves"}
      parent={pathToMemo(id)}
      isAllowed={({ canReplace }) => canReplace}
      change={change}
    >
      {(memo) => (
        <ReplaceForm memo={memo} stepId={stepId ?? ""} change={change} />
      )}
    </MemoDrawer>
  )
}

function ReplaceForm({
  memo,
  stepId,
  change: { mutate, error, isPending, reset },
}: {
  memo: MemoDetails
  stepId: string
  change: Change
}) {
  const leave = useLeave()
  const backTo = pathToMemo(memo.id)
  const isSigned = memo.kind === "sign"
  const people = useQuery(memoPeopleQuery)
  const steps = latestOf(memo)?.steps ?? []
  const [step] = useState(steps.find((one) => one.id === stepId))
  const [person, setPerson] = useState<string | null>(null)
  const [reason, setReason] = useState("")

  if (people.error) {
    return <LoadProblem error={people.error} retry={people.refetch} />
  }
  if (!people.data || !step) {
    return (
      <Loading>
        <FormSkeleton fields={2} />
      </Loading>
    )
  }
  const chosen = people.data.find(({ code }) => code === person)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!person) return
    mutate(
      { type: "replace", step: stepId, person, reason },
      { onSuccess: () => leave(backTo) }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      <p className="text-sm text-muted-foreground">
        {isSigned
          ? "They sign with their own signature in the place of"
          : "They approve the memo in the place of"}{" "}
        {step.person.fullName}, who can't open the memo anymore then.
      </p>
      <FormField
        id="person"
        label={isSigned ? "Who signs instead" : "Who approves instead"}
        help={chosen?.awayUntil ? awayWords(chosen.awayUntil) : undefined}
        problem={fieldProblem(
          error,
          "person",
          "Choose someone who works here and isn't in this memo yet."
        )}
      >
        <SearchSelect
          id="person"
          placeholder="Search employees"
          people
          options={people.data
            .filter(
              ({ code }) => !steps.some(({ person }) => person.code === code)
            )
            .map(({ code, fullName }) => ({
              value: code,
              label: fullName,
              detail: code,
            }))}
          onChange={(code) => {
            setPerson(code)
            if (error) reset()
          }}
          required
        />
      </FormField>
      <FormField id="reason" label="Reason" help="It is part of the history.">
        <Textarea
          id="reason"
          placeholder={`Why someone else needs to ${isSigned ? "sign" : "approve"}`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={longestNote}
          required
        />
      </FormField>
      <FormButtons problem={memoProblem(error)} cancelTo={backTo}>
        <WaitingButton type="submit" isWaiting={isPending}>
          {isSigned ? "Change who signs" : "Change who approves"}
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}

export function PaperMemoPage() {
  const { id = "" } = useParams()
  const change = useSavePaper(id)
  const isThere = !!useQuery(memoQuery(id)).data?.versions[0].paper

  return (
    <MemoDrawer
      title={
        isThere && !change.isPending && !change.isSuccess
          ? "Change signed paper"
          : "Add signed paper"
      }
      parent={pathToMemo(id)}
      isAllowed={({ canAddPaper }) => canAddPaper}
      change={change}
    >
      {(memo) => <PaperForm memo={memo} change={change} />}
    </MemoDrawer>
  )
}

export function MemoCopiesPage() {
  const { id = "" } = useParams()
  const change = useChangeMemoCopies(id)

  return (
    <MemoDrawer
      title="Copied to"
      parent={pathToMemo(id)}
      isAllowed={({ canChangeCopied }) => canChangeCopied}
      change={change}
    >
      {(memo) => <CopiesForm memo={memo} change={change} />}
    </MemoDrawer>
  )
}

function CopiesForm({
  memo,
  change: { mutate, error, isPending, reset },
}: {
  memo: MemoDetails
  change: ReturnType<typeof useChangeMemoCopies>
}) {
  const leave = useLeave()
  const backTo = pathToMemo(memo.id)
  const everyone = useQuery(employeesQuery)
  const [copied, setCopied] = useState(memo.copied)

  if (everyone.error) {
    return <LoadProblem error={everyone.error} retry={everyone.refetch} />
  }
  if (!everyone.data) {
    return (
      <Loading>
        <FormSkeleton fields={1} />
      </Loading>
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate(
      copied.map(({ code }) => code),
      { onSuccess: () => leave(backTo) }
    )
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <FormField
        id="copied"
        label="People"
        help={
          memo.status === "approved"
            ? "They see the approved memo, but not its review."
            : "They get the memo once everyone has signed, without its review."
        }
        problem={fieldProblem(
          error,
          "copied",
          "Choose people who work here now, at most 50."
        )}
      >
        <PeopleSelect
          id="copied"
          people={everyone.data.filter(
            ({ code, status }) =>
              status !== "left" && code !== memo.initiator.code
          )}
          selected={copied}
          onChange={(next) => {
            setCopied(next)
            if (error) reset()
          }}
        />
      </FormField>
      <FormButtons problem={memoProblem(error)} cancelTo={backTo}>
        <WaitingButton type="submit" isWaiting={isPending}>
          Save changes
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}
