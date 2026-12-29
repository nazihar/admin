import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router"

import { FormField } from "@/components/form-field"
import { SignInCard } from "@/components/sign-in-card"
import { WaitingButton } from "@/components/waiting-button"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Refused, useSignIn } from "@/lib/api"
import { cn } from "@/lib/utils"
import { appName } from "../../shared/brand"

type Login = { email: string; password: string }

const words = {
  wrong_password:
    "The email or password is wrong. If you forgot it, choose a new one with the link below.",
  too_many_tries:
    "Too many tries, so signing in is paused for a while. To get in now, choose a new password with the link below.",
}
const newPasswordLink = (
  <Link to="/set-password" className={cn(buttonVariants({ variant: "link" }))}>
    First time here, or forgot your password?
  </Link>
)

export function SignInPage() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const { mutate, error, isPending } = useSignIn()
  /** An admin on a new device, with what they typed before the code. */
  const [login, setLogin] = useState<Login | null>(null)

  function signIn(values: Login & { code?: string; isNewCode?: boolean }) {
    mutate(values, {
      // Back to the page they were on, if there was one.
      onSuccess: () =>
        navigate(typeof state === "string" ? state : "/", { replace: true }),
      onError: (problem) => {
        if (problem instanceof Refused && problem.code === "code_needed") {
          setLogin({ email: values.email, password: values.password })
        }
      },
    })
  }

  function handleSubmit(values: FormData) {
    signIn({
      email: String(values.get("email")),
      password: String(values.get("password")),
    })
  }

  if (login) {
    return (
      <SignInCard
        key="code"
        title="Check your email"
        description={`This device is new for you, and you are an admin. We sent a code to ${login.email}. It works for 10 minutes, and you need it only once here. Look in the spam folder too.`}
        error={error}
        words={words}
        onSubmit={(values) =>
          signIn({ ...login, code: String(values.get("code")).trim() })
        }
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
        <WaitingButton type="submit" isWaiting={isPending}>
          Sign in
        </WaitingButton>
        <Button
          type="button"
          variant="link"
          disabled={isPending}
          onClick={() => signIn({ ...login, isNewCode: true })}
        >
          Send a new code
        </Button>
        {newPasswordLink}
      </SignInCard>
    )
  }

  return (
    <SignInCard
      title={`Sign in to ${appName}`}
      description="Use your company email and your password for this tool."
      error={error}
      words={words}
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
      <FormField id="password" label="Password">
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="Your password"
          autoComplete="current-password"
          required
        />
      </FormField>
      <WaitingButton type="submit" isWaiting={isPending}>
        Sign in
      </WaitingButton>
      {newPasswordLink}
    </SignInCard>
  )
}
