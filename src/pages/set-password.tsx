import { useState } from "react"
import { Link, useNavigate } from "react-router"

import { FormField } from "@/components/form-field"
import { SignInCard } from "@/components/sign-in-card"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fieldProblem, useSendCode, useSetPassword } from "@/lib/api"
import { cn } from "@/lib/utils"
import { longestPassword, shortestPassword } from "../../shared/passwords"

/** For the first password and for a forgotten one. */
export function SetPasswordPage() {
  const [email, setEmail] = useState<string | null>(null)

  return email === null ? (
    <AskForCode onSent={setEmail} />
  ) : (
    <ChoosePassword email={email} onAskAgain={() => setEmail(null)} />
  )
}

function AskForCode({ onSent }: { onSent: (email: string) => void }) {
  const { mutate, error, isPending } = useSendCode()

  function handleSubmit(values: FormData) {
    const email = String(values.get("email"))
    mutate(email, { onSuccess: () => onSent(email) })
  }

  return (
    <SignInCard
      key="ask"
      title="Set your password"
      description="We'll email you a code, to check that the address is yours."
      error={error}
      onSubmit={handleSubmit}
    >
      <FormField id="email" label="Company email">
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="name@company.com"
          autoComplete="username"
          required
        />
      </FormField>
      <WaitingButton type="submit" isWaiting={isPending}>
        Email me a code
      </WaitingButton>
      <Link to="/sign-in" className={cn(buttonVariants({ variant: "link" }))}>
        Back to sign in
      </Link>
    </SignInCard>
  )
}

function ChoosePassword({
  email,
  onAskAgain,
}: {
  email: string
  onAskAgain: () => void
}) {
  const navigate = useNavigate()
  const { mutate, error, isPending } = useSetPassword()
  const shortPassword = fieldProblem(
    error,
    "password",
    `Admins need at least ${shortestPassword.admin} characters.`
  )

  function handleSubmit(values: FormData) {
    mutate(
      {
        email,
        code: String(values.get("code")).trim(),
        password: String(values.get("password")),
      },
      { onSuccess: () => navigate("/", { replace: true }) }
    )
  }

  return (
    <SignInCard
      key="choose"
      title="Check your email"
      description={`If ${email} has a login here, a code is on its way. It works for 5 minutes. Look in the spam folder too.`}
      error={shortPassword ? null : error}
      onSubmit={handleSubmit}
    >
      <FormField id="code" label="Code">
        <Input
          id="code"
          name="code"
          inputMode="numeric"
          placeholder="123456"
          autoComplete="one-time-code"
          maxLength={20}
          autoFocus
          required
        />
      </FormField>
      <FormField
        id="password"
        label="New password"
        help={`At least ${shortestPassword.everyone} characters. Admins need ${shortestPassword.admin}.`}
        problem={shortPassword}
      >
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="A password you use only here"
          autoComplete="new-password"
          minLength={shortestPassword.everyone}
          maxLength={longestPassword}
          required
        />
      </FormField>
      <WaitingButton type="submit" isWaiting={isPending}>
        Save and sign in
      </WaitingButton>
      <Button type="button" variant="link" onClick={onAskAgain}>
        Send a new code
      </Button>
    </SignInCard>
  )
}
