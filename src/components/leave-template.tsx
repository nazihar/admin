import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Trash2Icon } from "lucide-react"
import { useNavigate } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { useLeave } from "@/components/modal"
import { Button } from "@/components/ui/button"
import {
  memoTemplatesQuery,
  useDeleteMemo,
  useDeleteTemplate,
} from "@/lib/memo-api"
import { memoProblem } from "@/lib/memo-words"

type Saving = {
  /** Otherwise the page would save it again. */
  stop: () => Promise<void>
  goOn: () => void
}

const list = "/settings/memos"

/** Asks before what someone changed in a template goes. */
export function LeaveTemplate({
  isOpen,
  close,
  isNew,
  draftId,
  stop,
  goOn,
}: Saving & {
  isOpen: boolean
  close: () => void
  isNew: boolean
  /** Empty until something was sent. */
  draftId: () => string | null
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { mutateAsync, error, isPending, reset } = useDeleteMemo()

  async function leave() {
    await stop()
    const id = draftId()
    try {
      if (id) await mutateAsync(id)
      void queryClient.invalidateQueries(memoTemplatesQuery)
      void navigate(list)
    } catch {
      // The dialog says why.
      goOn()
    }
  }

  return (
    <AskDialog
      isOpen={isOpen}
      close={() => {
        close()
        reset()
      }}
      title="Leave without saving?"
      yes={isNew ? "Delete it" : "Discard changes"}
      problem={memoProblem(error)}
      isPending={isPending}
      onYes={() => void leave()}
    >
      {isNew
        ? "What you filled in here is deleted. Nobody else has seen it."
        : "What you changed here is lost. The template stays as it was."}
    </AskDialog>
  )
}

export function DeleteTemplate({ id, stop, goOn }: Saving & { id: string }) {
  const leave = useLeave()
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending, reset } = useDeleteTemplate(id)

  return (
    <>
      <Button variant="outline" onClick={() => setIsAsking(true)}>
        <Trash2Icon />
        Delete template
      </Button>
      <AskDialog
        isOpen={isAsking}
        close={() => {
          setIsAsking(false)
          reset()
        }}
        title="Delete this template?"
        yes="Delete template"
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() =>
          void stop().then(() =>
            mutate(undefined, {
              onSuccess: () => leave(list),
              onError: goOn,
            })
          )
        }
      >
        Nobody can start a memo from it anymore. Memos that were made from it
        stay as they are.
      </AskDialog>
    </>
  )
}
