import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"

import { AskDialog } from "@/components/ask-dialog"
import { Form } from "@/components/form"
import { FormFooter } from "@/components/form-footer"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { SignatureEditor } from "@/components/signature-editor"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { usePageDrawer } from "@/hooks/use-page-drawer"
import { formatDay } from "@/lib/format"
import { ownSignatureQuery, useSaveSignature } from "@/lib/memo-api"
import { refusalWords } from "@/lib/refusal-words"
import { cutSignature, type Ink } from "@/lib/signature"
import type { Me } from "../../shared/employees"
import type { OwnSignature } from "../../shared/memos"

/** Opens over any page, from the user menu. */
export function OwnSignatureDrawer({ me }: { me: Me }) {
  const { value, page } = usePageDrawer("signature")
  if (value === null || !me.employee) return null

  return (
    <Modal title="My signature" parent={page}>
      <OwnSignatureForm cancelTo={page} />
    </Modal>
  )
}

function OwnSignatureForm({ cancelTo }: { cancelTo: string }) {
  const { data, error, refetch } = useQuery(ownSignatureQuery)
  const leave = useLeave()
  const { mutate, error: saveError, isPending, reset } = useSaveSignature()
  const [ink, setInk] = useState<Ink | null>(null)
  const [isMissing, setIsMissing] = useState(false)

  if (error) return <LoadProblem error={error} retry={refetch} />
  if (data === undefined) {
    return (
      <Loading>
        <FormSkeleton fields={2} />
      </Loading>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ink) return setIsMissing(true)
    mutate(await cutSignature(ink), { onSuccess: () => leave(cancelTo) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <p className="text-sm text-muted-foreground">
        It is put on the memos that you sign. Only you can add, change or use
        it.
      </p>
      {data && <SavedSignature signature={data} />}
      <SignatureEditor
        onChange={(next) => {
          setInk(next)
          setIsMissing(false)
          if (saveError) reset()
        }}
        problem={isMissing ? "Add your signature first." : null}
      />
      <FormFooter
        label="Save signature"
        error={saveError}
        isPending={isPending}
        cancelTo={cancelTo}
      />
    </Form>
  )
}

function SavedSignature({ signature }: { signature: OwnSignature }) {
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending, reset } = useSaveSignature()

  function close() {
    setIsAsking(false)
    reset()
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-center rounded-lg border bg-white p-3">
        <img
          src={signature.image}
          alt="Your signature now"
          className="max-h-24 object-contain"
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Saved {formatDay(signature.savedAt)}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setIsAsking(true)}
        >
          Remove
        </Button>
      </div>
      <AskDialog
        isOpen={isAsking}
        close={close}
        title="Remove your signature?"
        yes="Remove"
        problem={error && refusalWords(error)}
        isPending={isPending}
        onYes={() => mutate(null, { onSuccess: close })}
      >
        Memos that you signed keep it. To sign another one, you add it again.
      </AskDialog>
    </div>
  )
}
