import { useState, type FormEvent } from "react"
import { FileUpIcon, MapPinIcon, PlusIcon, PrinterIcon } from "lucide-react"
import { Link } from "react-router"

import { FilePicker } from "@/components/file-picker"
import { Form } from "@/components/form"
import { FormButtons } from "@/components/form-footer"
import { FormField } from "@/components/form-field"
import { ChosenFiles } from "@/components/memo-attachments-field"
import { MemoPrint } from "@/components/memo-print"
import { MemoSigners } from "@/components/memo-signers"
import { useLeave } from "@/components/modal"
import { PersonName } from "@/components/person"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WaitingButton } from "@/components/waiting-button"
import { useChooseFiles } from "@/hooks/use-choose-files"
import type { ReadyFile } from "@/lib/files"
import { formatMoment } from "@/lib/format"
import type { useSavePaper } from "@/lib/memo-api"
import { prepareScan } from "@/lib/memo-files"
import {
  memoProblem,
  pathAfter,
  pathToMemo,
  signerWords,
} from "@/lib/memo-words"
import { alertTones, buttonTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import { mostAttached } from "../../shared/files"
import {
  longestPlace,
  type MemoDetails,
  type MemoFile,
  type MemoVersion,
  type SignedPaper,
} from "../../shared/memos"

/** Between the last approval and the scan. */
export function PaperNote({
  memo,
  version,
}: {
  memo: MemoDetails
  version: MemoVersion
}) {
  if (!memo.canAddPaper) {
    return (
      <Alert role="status" className={alertTones.cyan}>
        <PrinterIcon />
        <AlertTitle>
          Everyone approved it. {memo.initiator.fullName} now collects the
          signatures on paper{memo.isApprover && ", also yours"}.
        </AlertTitle>
      </Alert>
    )
  }
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border p-3 text-sm",
        alertTones.cyan
      )}
    >
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-medium">
          Everyone approved it. Now it needs signatures on paper.
        </p>
        <p className="opacity-80">
          Print it, let{" "}
          {version.steps.length === 2 ? "both" : `all ${version.steps.length}`}{" "}
          people sign, then add the scan or photos here. Keep the paper.
        </p>
      </div>
      <div className="flex gap-2 text-foreground max-md:w-full max-md:*:h-11 max-md:*:flex-1">
        <MemoPrint memo={memo} version={version} label="Print" />
        <Link to={pathToMemo(memo.id, "paper")} className={buttonVariants()}>
          <FileUpIcon />
          Add signed paper
        </Link>
      </div>
    </div>
  )
}

/** Among the details, once the scan is there. */
export const PaperCard = ({
  paper: { by, at, place },
  changePath,
}: {
  paper: SignedPaper
  /** Empty for everyone but the writer. */
  changePath: string | null
}) => (
  <Card role="group" aria-label="Signed paper">
    <CardHeader className="border-b">
      <CardTitle>Signed paper</CardTitle>
      {changePath && (
        <CardAction>
          <Link
            to={changePath}
            aria-label="Change signed paper"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Change
          </Link>
        </CardAction>
      )}
    </CardHeader>
    <CardContent className="flex flex-col gap-2 text-sm">
      <PersonName name={by.name} code={by.code} />
      <span className="text-xs text-muted-foreground">
        Added {formatMoment(at)}
      </span>
      {place && (
        <span className="flex items-start gap-1.5">
          <MapPinIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 break-words">{place}</span>
        </span>
      )}
    </CardContent>
  </Card>
)

const scanTypes = ".pdf,.jpg,.jpeg,.png,.webp"

/** For the first time, or to change a scan that isn't right. */
export function PaperForm({
  memo,
  change: { mutate, error, isPending, reset },
}: {
  memo: MemoDetails
  change: ReturnType<typeof useSavePaper>
}) {
  const leave = useLeave()
  const backTo = pathToMemo(memo.id)
  // It stays the same while this is open and saves.
  const [{ paper, steps }] = useState(memo.versions[0])
  const [files, setFiles] = useState<(MemoFile | ReadyFile)[]>(
    paper?.files ?? []
  )
  const [place, setPlace] = useState(paper?.place ?? "")
  const [isMissing, setIsMissing] = useState(false)
  const { choose, problem, isBusy } = useChooseFiles({
    there: files,
    onAdd: (more) => {
      setFiles((all) => [...all, ...more])
      setIsMissing(false)
    },
    tooMany: `There can be at most ${mostAttached} files. Scan the pages into one PDF.`,
    prepare: prepareScan,
    wrongType: "isn't a PDF or photo",
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Large photos take a moment, and none may be left out.
    if (isBusy) return
    if (files.length === 0) return setIsMissing(true)
    mutate(
      { files, place: place.trim() || null },
      {
        onSuccess: () =>
          leave(paper ? backTo : pathAfter(memo.id, "paper_added")),
      }
    )
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => error && reset()}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5 text-sm">
            <h3 className="font-medium">Scan or photos</h3>
            <p className="text-muted-foreground">
              One PDF, or a photo of every page.
            </p>
          </div>
          {files.length > 0 && (
            <FilePicker
              label="Signed paper"
              variant="outline"
              multiple
              accept={scanTypes}
              onChoose={choose}
            >
              <PlusIcon />
              Add more
            </FilePicker>
          )}
        </div>
        {files.length === 0 && (
          <FilePicker
            label="Signed paper"
            variant="outline"
            className="h-20 w-full border-dashed"
            multiple
            accept={scanTypes}
            onChoose={choose}
          >
            <FileUpIcon />
            Choose files
          </FilePicker>
        )}
        {(problem ?? isMissing) && (
          <FieldError>{problem ?? "Add the scan or photos first."}</FieldError>
        )}
        <ChosenFiles
          label="Signed paper"
          files={files}
          onRemove={(file) =>
            setFiles((all) => all.filter((one) => one !== file))
          }
        />
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Check that everyone signed</h3>
        <MemoSigners steps={steps}>{signerWords}</MemoSigners>
      </div>
      <FormField
        id="place"
        label="Where the paper is kept (optional)"
        help="So people find it for an audit."
      >
        <Input
          id="place"
          placeholder="Such as a file or a shelf"
          autoComplete="off"
          value={place}
          onChange={(event) => setPlace(event.target.value)}
          maxLength={longestPlace}
        />
      </FormField>
      {!paper && (
        <p className="text-sm text-muted-foreground">
          The memo is approved then, and everyone in it gets an email. You can
          still change the scan if a page is missing.
        </p>
      )}
      <FormButtons
        problem={memoProblem(error)}
        cancelTo={backTo}
        cancelLabel="Back to the memo"
      >
        <WaitingButton
          type="submit"
          waiting={isBusy ? "Getting ready…" : "Sending…"}
          className={buttonTones.green}
          isWaiting={isPending || isBusy}
        >
          {paper ? "Save signed paper" : "Add signed paper"}
        </WaitingButton>
      </FormButtons>
    </Form>
  )
}
