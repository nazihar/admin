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
import type { RefusalCode } from "../../shared/refusals"

const wordsFor: Partial<Record<RefusalCode, string>> = {
  wrong_password: "The email or password is wrong.",
  wrong_code: "This code is wrong or too old. You can ask for a new one.",
  password_too_short:
    "You are an admin now, so you need a longer password. Choose one with the link below.",
  too_many_tries: "Too many tries. Wait a while, then try again.",
  invalid: "Check what you typed, then try again.",
}

/** The page around the forms that people see before they are signed in. */
export function SignInCard({
  title,
  description,
  error,
  onSubmit,
  children,
}: {
  title: string
  description: string
  error: Error | null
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
    ((error instanceof Refused && wordsFor[error.code]) ||
      "This didn't work. Check your connection, then try again.")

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
