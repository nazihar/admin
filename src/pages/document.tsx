import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { OpenedFile } from "@/components/opened-file"
import { PersonName } from "@/components/person"
import { DetailsSkeleton, Loading } from "@/components/skeletons"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import {
  documentQuery,
  employeeQuery,
  Refused,
  useChangeRecord,
} from "@/lib/api"
import { formatFileSize } from "@/lib/files"
import { formatMoment } from "@/lib/format"
import { documentKindLabels } from "@/lib/labels"
import { recordPath } from "@/lib/record-tabs"
import { buttonTones, statuses } from "@/lib/status"
import type { EmployeeDocument } from "../../shared/documents"
import type { EmployeeRecord } from "../../shared/employees"

export function DocumentPage() {
  const { code = "", id = "" } = useParams()
  const { data: record, error, refetch } = useQuery(employeeQuery(code))
  const document = record?.documents?.find((one) => one.id === id)
  /** The record loads again before the drawer closes. */
  const [isRemoving, setIsRemoving] = useState(false)

  return (
    <Modal
      title={document ? documentKindLabels[document.kind] : "Document"}
      parent={recordPath(code, "document")}
      isDetails
    >
      {record && document ? (
        <Document
          record={record}
          document={document}
          setIsRemoving={setIsRemoving}
        />
      ) : (record || error) && !isRemoving ? (
        <LoadProblem
          error={error ?? new Refused({ error: "not_found" })}
          retry={refetch}
        />
      ) : (
        <Loading>
          <DetailsSkeleton rows={4} />
        </Loading>
      )}
    </Modal>
  )
}

function Document({
  record,
  document,
  setIsRemoving,
}: {
  record: EmployeeRecord
  document: EmployeeDocument
  setIsRemoving: (isRemoving: boolean) => void
}) {
  const { code } = record.identity
  const { id, name, size, addedAt, addedBy, isWaiting } = document
  const file = useQuery(documentQuery(code, id))
  const { mutate, mutateAsync, error, isPending, reset } = useChangeRecord(code)
  const leave = useLeave()
  const [asked, setAsked] = useState<"accept" | "remove" | null>(null)
  const isHr = record.relation === "hr"
  const mayRemove = isHr || (record.relation === "self" && isWaiting)

  const ask = (step: "accept" | "remove") => {
    reset()
    setAsked(step)
  }

  /** This is gone from the screen before the answer to `mutate` arrives. */
  async function remove() {
    setIsRemoving(true)
    try {
      await mutateAsync({ type: "removeDocument", id })
      leave(recordPath(code, "document"))
    } catch {
      // The dialog shows it.
      setIsRemoving(false)
    }
  }

  return (
    <>
      <dl className="flex flex-col gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">File</dt>
          <dd className="break-all">
            {name}, {formatFileSize(size)}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-xs text-muted-foreground">
            Added on {formatMoment(addedAt)}
          </dt>
          <dd>
            <PersonName {...addedBy} />
          </dd>
        </div>
        {isWaiting && (
          <div>
            <StatusBadge status="waitingHr" />
          </div>
        )}
      </dl>

      {file.error ? (
        <LoadProblem error={file.error} retry={file.refetch} />
      ) : file.data ? (
        <OpenedFile file={file.data} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Opening the file…
        </p>
      )}

      {(mayRemove || (isHr && isWaiting)) && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {isHr && isWaiting && (
            <Button
              className={buttonTones[statuses.accepted.tone]}
              onClick={() => ask("accept")}
            >
              Accept
            </Button>
          )}
          {mayRemove && (
            <Button variant="outline" onClick={() => ask("remove")}>
              Remove
            </Button>
          )}
        </div>
      )}

      <AskDialog
        isOpen={asked === "accept"}
        close={() => setAsked(null)}
        title="Accept this document?"
        yes="Accept"
        tone={statuses.accepted.tone}
        problem={error && "Not saved. Reload the page, then try again."}
        isPending={isPending}
        onYes={() =>
          mutate(
            { type: "acceptDocument", id },
            { onSuccess: () => setAsked(null) }
          )
        }
      >
        It then counts as part of the record, and only HR can remove it.
      </AskDialog>
      <AskDialog
        isOpen={asked === "remove"}
        close={() => setAsked(null)}
        title="Remove this document?"
        yes="Remove"
        problem={error && "Not removed. Reload the page, then try again."}
        isPending={isPending}
        onYes={() => void remove()}
      >
        Nobody can open it here anymore.
      </AskDialog>
    </>
  )
}
