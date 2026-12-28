import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { PaperclipIcon } from "lucide-react"

import { AskDialog } from "@/components/ask-dialog"
import { EmptyState } from "@/components/empty-state"
import { FileField } from "@/components/file-field"
import { FileItem } from "@/components/file-item"
import { Form } from "@/components/form"
import { LoadProblem } from "@/components/load-problem"
import { OpenedFile } from "@/components/opened-file"
import { PersonName } from "@/components/person"
import { WaitingButton } from "@/components/waiting-button"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ItemGroup } from "@/components/ui/item"
import {
  attachedFileQuery,
  attachedFilesQuery,
  useChangeFiles,
} from "@/lib/api"
import type { ReadyFile } from "@/lib/files"
import { formatMoment } from "@/lib/format"
import { refusalWords } from "@/lib/refusal-words"
import type { AttachedFile, FilePlace } from "../../shared/files"

type Place = { place: FilePlace; id: string }

/** The files of one request, thing, notice or task. */
export function AttachedFilesCard({
  place,
  id,
  about,
}: Place & {
  /** Who can see them, where that isn't everyone who sees the rest. */
  about?: string
}) {
  const { data, error, refetch } = useQuery(attachedFilesQuery(place, id))
  const [isAdding, setIsAdding] = useState(false)
  const [opened, setOpened] = useState<AttachedFile | null>(null)
  if (error) return <LoadProblem error={error} retry={refetch} />
  // Without files, whoever can't add one has nothing to see here.
  if (!data || (data.files.length === 0 && !data.canAdd)) return null

  const isEmpty = data.files.length === 0
  const button = data.canAdd && (
    <Button variant="outline" size="sm" onClick={() => setIsAdding(true)}>
      <PaperclipIcon />
      Add file
    </Button>
  )

  return (
    <Card role="group" aria-label="Files">
      <CardHeader className="border-b">
        <CardTitle>Files</CardTitle>
        {about && <CardDescription>{about}</CardDescription>}
        {!isEmpty && button && <CardAction>{button}</CardAction>}
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <EmptyState title="No files yet" action={button} />
        ) : (
          <ItemGroup className="gap-2">
            {data.files.map((file) => (
              <FileItem
                key={file.id}
                file={file}
                render={
                  <button type="button" onClick={() => setOpened(file)} />
                }
              />
            ))}
          </ItemGroup>
        )}
      </CardContent>

      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent>
          <AddFile place={place} id={id} close={() => setIsAdding(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={opened !== null} onOpenChange={() => setOpened(null)}>
        <DialogContent>
          {opened && (
            <ShowFile
              place={place}
              id={id}
              file={opened}
              close={() => setOpened(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function AddFile({ place, id, close }: Place & { close: () => void }) {
  const { mutate, error, isPending, reset } = useChangeFiles(place, id)
  const [file, setFile] = useState<ReadyFile | null>(null)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // The form is inside another one's drawer.
    event.stopPropagation()
    if (file) mutate({ add: file }, { onSuccess: close })
  }

  return (
    <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Add a file</DialogTitle>
      </DialogHeader>
      <FileField
        file={file}
        setFile={(next) => {
          reset()
          setFile(next)
        }}
      />
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {error && refusalWords(error)}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <WaitingButton waiting="Sending…" type="submit" isWaiting={isPending}>
          Add file
        </WaitingButton>
      </DialogFooter>
    </Form>
  )
}

function ShowFile({
  place,
  id,
  file,
  close,
}: Place & { file: AttachedFile; close: () => void }) {
  const { data, error, refetch } = useQuery(
    attachedFileQuery(place, id, file.id)
  )
  const change = useChangeFiles(place, id)
  const [isAsking, setIsAsking] = useState(false)

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 break-all">{file.name}</DialogTitle>
        <DialogDescription>
          Added on {formatMoment(file.addedAt)}
        </DialogDescription>
      </DialogHeader>
      <PersonName {...file.addedBy} />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <OpenedFile file={data} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Opening the file…
        </p>
      )}
      {file.canRemove && (
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              change.reset()
              setIsAsking(true)
            }}
          >
            Remove
          </Button>
        </DialogFooter>
      )}
      <AskDialog
        isOpen={isAsking}
        close={() => setIsAsking(false)}
        title="Remove this file?"
        yes="Remove"
        problem={
          change.error && "Not removed. Reload the page, then try again."
        }
        isPending={change.isPending}
        onYes={() => change.mutate({ remove: file.id }, { onSuccess: close })}
      >
        Nobody can open it here anymore.
      </AskDialog>
    </>
  )
}
