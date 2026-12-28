import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { Modal } from "@/components/modal"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { fieldProblem, Refused, useChangeUser, usersQuery } from "@/lib/api"
import { roleLabels } from "@/lib/labels"
import { buttonTones, statuses } from "@/lib/status"
import type { Role } from "../../shared/access"
import { roles, type LoginState, type UserEntry } from "../../shared/users"

const roleHelp: Record<Role, string> = {
  hr: "Sees and changes every employee's record, except their own.",
  it: "Answers office requests, and looks after equipment with its prices. Doesn't see other people's private details.",
  admin:
    "Manages logins and roles, and the records of people in HR. Answers leave and attendance requests while HR is away. Sees equipment. Doesn't see other people's private details.",
}

const loginHelp: Record<LoginState, string> = {
  active: "They can sign in with this email.",
  invited: "They can sign in with this email, but haven't yet.",
  disabled: "They can't sign in until you switch the login on again.",
  none: "They can't sign in yet. Their company email will be their login.",
}

const loginQuestions = {
  give: {
    title: "Give a login?",
    text: "They can sign in to the tool from now on, and get an email about it.",
    yes: "Give a login",
    tone: statuses.invited.tone,
  },
  on: {
    title: "Switch on this login?",
    text: "They can sign in to the tool again.",
    yes: "Switch on login",
    tone: statuses.active.tone,
  },
  off: {
    title: "Switch off this login?",
    text: "They can't use the tool until you switch it on again. Their record stays.",
    yes: "Switch off login",
    tone: statuses.disabled.tone,
  },
}

export function UserPage() {
  const { id = "" } = useParams()
  const { data: users, error, refetch } = useQuery(usersQuery)
  const user = users?.find((entry) => entry.id === id)

  return (
    <Modal title={user?.name ?? "User"} parent="/users" isDetails>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : user ? (
        <>
          <LoginCard user={user} />
          {user.login !== "none" && !user.isMe && (
            <EmailCard key={user.email} user={user} />
          )}
          {user.login !== "none" && (
            <RolesCard key={user.roles.join()} user={user} />
          )}
          {user.isMe && (
            <p className="text-sm text-muted-foreground">
              This is you. Only another admin can change your login and roles.
            </p>
          )}
        </>
      ) : users ? (
        <LoadProblem
          error={new Refused({ error: "not_found" })}
          retry={refetch}
        />
      ) : (
        <Loading>
          <DetailsSkeleton rows={2} />
          <DetailsSkeleton title="Login email" rows={1} />
        </Loading>
      )}
    </Modal>
  )
}

function Footer({
  error,
  children,
}: {
  error: Error | null
  children: ReactNode
}) {
  return (
    <CardFooter className="flex-wrap justify-end gap-2">
      <p role="alert" className="text-sm text-destructive">
        {error && "Not saved. Reload the page, then try again."}
      </p>
      {children}
    </CardFooter>
  )
}

function LoginCard({ user }: { user: UserEntry }) {
  const { mutate, error, isPending, reset } = useChangeUser(user.id)
  const step = (
    { none: "give", disabled: "on", active: "off", invited: "off" } as const
  )[user.login]
  // The question stays the same while it closes, after the login has changed.
  const [asked, setAsked] = useState<keyof typeof loginQuestions>(step)
  const [isAsking, setIsAsking] = useState(false)
  const question = loginQuestions[asked]
  const close = () => {
    setIsAsking(false)
    reset()
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>
          <PersonName name={user.name} code={user.code} />
        </CardTitle>
        <CardAction>
          <StatusBadge status={user.login} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm">
        <span className="break-words">{user.email}</span>
        <span className="text-muted-foreground">{loginHelp[user.login]}</span>
      </CardContent>
      {!user.isMe && (
        <CardFooter className="justify-end">
          <Button
            className={buttonTones[loginQuestions[step].tone]}
            onClick={() => {
              setAsked(step)
              setIsAsking(true)
            }}
          >
            {loginQuestions[step].yes}
          </Button>
        </CardFooter>
      )}
      <AskDialog
        isOpen={isAsking}
        close={close}
        title={question.title}
        yes={question.yes}
        tone={question.tone}
        problem={error && "Not saved. Reload the page, then try again."}
        isPending={isPending}
        onYes={() =>
          mutate(
            asked === "give"
              ? { type: "giveLogin" }
              : { type: "change", disabled: asked === "off" },
            { onSuccess: close }
          )
        }
      >
        {question.text}
      </AskDialog>
    </Card>
  )
}

/** For a new company address, or one that was given wrongly. */
function EmailCard({ user }: { user: UserEntry }) {
  const { mutate, error, isPending } = useChangeUser(user.id)
  const known = user.companyEmail ?? user.email
  const [email, setEmail] = useState(known)
  const isTaken = error instanceof Refused && error.code === "email_taken"
  const problem = isTaken
    ? "Someone else already uses this address."
    : fieldProblem(error, "email", "Enter an email address.")

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "changeEmail", email: email.trim() })
  }

  return (
    <Form onSubmit={handleSubmit}>
      <Card role="group" aria-label="Login email">
        <CardHeader className="border-b">
          <CardTitle>Login email</CardTitle>
        </CardHeader>
        <CardContent>
          <FormField
            id="email"
            label="Company email"
            help="After a change they are signed out, and choose a new password with a code sent to the new address."
            problem={problem}
          >
            <Input
              id="email"
              type="email"
              placeholder="name@company.com"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </FormField>
        </CardContent>
        <Footer error={problem ? null : error}>
          <Button
            type="submit"
            disabled={
              isPending ||
              email.trim().toLowerCase() === user.email.toLowerCase()
            }
          >
            Change email
          </Button>
        </Footer>
      </Card>
    </Form>
  )
}

function RolesCard({ user }: { user: UserEntry }) {
  const { mutate, error, isPending } = useChangeUser(user.id)
  const [chosen, setChosen] = useState(user.roles)
  const isChanged = roles.some(
    (role) => chosen.includes(role) !== user.roles.includes(role)
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutate({ type: "change", roles: chosen })
  }

  return (
    <Form onSubmit={handleSubmit}>
      <Card role="group" aria-label="Roles">
        <CardHeader className="border-b">
          <CardTitle>Roles</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            {roles.map((role) => (
              <Field key={role} orientation="horizontal">
                <Checkbox
                  id={role}
                  checked={chosen.includes(role)}
                  disabled={user.isMe}
                  onCheckedChange={(checked) =>
                    setChosen((others) =>
                      checked
                        ? [...others, role]
                        : others.filter((other) => other !== role)
                    )
                  }
                />
                <FieldContent>
                  <FieldLabel htmlFor={role}>{roleLabels[role]}</FieldLabel>
                  <FieldDescription>{roleHelp[role]}</FieldDescription>
                </FieldContent>
              </Field>
            ))}
          </FieldGroup>
        </CardContent>
        {!user.isMe && (
          <Footer error={error}>
            <WaitingButton
              type="submit"
              isWaiting={isPending}
              disabled={!isChanged}
            >
              Save roles
            </WaitingButton>
          </Footer>
        )}
      </Card>
    </Form>
  )
}
