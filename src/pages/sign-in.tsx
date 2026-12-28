import { Link, useLocation, useNavigate } from "react-router"

import { FormField } from "@/components/form-field"
import { SignInCard } from "@/components/sign-in-card"
import { WaitingButton } from "@/components/waiting-button"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSignIn } from "@/lib/api"
import { cn } from "@/lib/utils"
import { appName } from "../../shared/brand"

export function SignInPage() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const { mutate, error, isPending } = useSignIn()

  function handleSubmit(values: FormData) {
    mutate(
      {
        email: String(values.get("email")),
        password: String(values.get("password")),
      },
      {
        // Back to the page they were on, if there was one.
        onSuccess: () =>
          navigate(typeof state === "string" ? state : "/", { replace: true }),
      }
    )
  }

  return (
    <SignInCard
      title={`Sign in to ${appName}`}
      description="Use your company email and your password for this tool."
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
      <Link
        to="/set-password"
        className={cn(buttonVariants({ variant: "link" }))}
      >
        First time here, or forgot your password?
      </Link>
    </SignInCard>
  )
}
