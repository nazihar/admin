import type { FormEvent, ReactNode } from "react"
import { Form } from "@/components/form"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { Logo } from "@/components/logo"
import { Refused } from "@/lib/api"
import { shortestPassword } from "../../shared/passwords"
import type { RefusalCode } from "../../shared/refusals"

type Words = Partial<Record<RefusalCode, string>>
const wordsFor: Words = {
  wrong_password: "The email or password is wrong.",
  wrong_code: "This code is wrong or too old. You can ask for a new one.",
  password_too_short: `Admins need a password of at least ${shortestPassword.admin} characters. Choose a new one with the link below.`,
  code_not_sent:
    "We couldn't email your code. Try again, or choose a new password with the link below.",
  busy: "Many people are signing in right now. Try again in a minute.",
  too_many_tries: "Too many tries. Wait a while, then try again.",
  invalid: "Check what you typed, then try again.",
}

/** The page around the forms that people see before they are signed in. */
export function SignInCard({
  title,
  description,
  error,
  words,
  onSubmit,
  children,
}: {
  title: string
  description: string
  error: Error | null
  /** Where this page has better words for a refusal. */
  words?: Words
  onSubmit: (values: FormData) => void
  children: ReactNode
}) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit(new FormData(event.currentTarget))
  }

  const isAsking = error instanceof Refused && error.code === "code_needed"
  const problem =
    error &&
    !isAsking &&
    ((error instanceof Refused &&
      (words?.[error.code] ?? wordsFor[error.code])) ||
      // The browser says this when it can't reach the site at all.
      (error instanceof TypeError
        ? "The site can't be reached. Check your connection, then try again."
        : "Something went wrong here, not with what you typed. Try again in a minute."))

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <Logo className="h-28 w-auto dark:brightness-0 dark:invert" />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form onSubmit={handleSubmit}>
            <FieldGroup>
              {children}
              {problem && <FieldError>{problem}</FieldError>}
            </FieldGroup>
          </Form>
        </CardContent>
      </Card>
    </main>
  )
}
