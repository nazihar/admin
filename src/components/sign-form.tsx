import { useState, type FormEvent, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormButtons } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { SignatureEditor } from "@/components/signature-editor"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Refused } from "@/lib/api"
import { ownSignatureQuery, useSaveSignature } from "@/lib/memo-api"
import { memoProblem } from "@/lib/memo-words"
import { cutSignature, type Ink } from "@/lib/signature"
import { buttonTones } from "@/lib/status"

/**
 * Asks for the password before a signature is used. Whoever has none yet adds
 * it here, and it is kept for the next memo.
 */
export function SignForm({
  label,
  children,
  error,
  isPending,
  onSign,
  onChange,
  cancelTo,
}: {
  /** On the button, such as "Sign". */
  label: string
  /** What signing does. */
  children: ReactNode
  error: Error | null
  isPending: boolean
  onSign: (password: string) => void
  onChange: () => void
  cancelTo: string
}) {
  const own = useQuery(ownSignatureQuery)
  const save = useSaveSignature()
  const [ink, setInk] = useState<Ink | null>(null)
  const [isChanging, setIsChanging] = useState(false)
  const [isMissing, setIsMissing] = useState(false)
  const [password, setPassword] = useState("")

  if (own.error) return <LoadProblem error={own.error} retry={own.refetch} />
  if (own.data === undefined) {
    return (
      <Loading>
        <FormSkeleton fields={2} />
      </Loading>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (own.data && !isChanging) return onSign(password)
    if (!ink) return setIsMissing(true)
    save.mutate(await cutSignature(ink), {
      onSuccess: () => {
        setIsChanging(false)
        onSign(password)
      },
    })
  }

  const isWrong = error instanceof Refused && error.code === "wrong_password"
  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={(event) => void handleSubmit(event)}
      onChange={onChange}
    >
      {children}
      <div className="flex flex-col gap-2">
        {own.data && (
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Your signature</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsChanging(!isChanging)
                setInk(null)
                setIsMissing(false)
              }}
            >
              {isChanging ? "Keep the last one" : "Change"}
            </Button>
          </div>
        )}
        {own.data && !isChanging ? (
          <div className="flex justify-center rounded-lg border bg-white p-3">
            <img
              src={own.data.image}
              alt="Your signature"
              className="max-h-20 object-contain"
            />
          </div>
        ) : (
          <>
            <SignatureEditor
              onChange={(next) => {
                setInk(next)
                setIsMissing(false)
                save.reset()
              }}
              problem={isMissing ? "Add your signature first." : null}
            />
            <p className="text-sm text-muted-foreground">
              {own.data
                ? "It takes the place of the last one for your next memos too."
                : "It is kept for your next memos, so you do this only once."}
            </p>
          </>
        )}
      </div>
      <FormField
        id="password"
        label="Your password"
        help="The one that you sign in with. It shows that it is really you."
        problem={isWrong ? memoProblem(error) : null}
      >
        <Input
          id="password"
          type="password"
          placeholder="Your password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </FormField>
      <FormButtons
        problem={memoProblem(save.error ?? (isWrong ? null : error))}
        cancelTo={cancelTo}
        cancelLabel="Back to the memo"
      >
        <WaitingButton
          type="submit"
          className={buttonTones.green}
          isWaiting={isPending || save.isPending}
        >
          {label}
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}
