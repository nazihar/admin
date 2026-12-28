import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { DownloadIcon, Trash2Icon } from "lucide-react"
import { Navigate, useNavigate, useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormButtons } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import {
  MemoApproversField,
  RoleSelect,
  type Approver,
} from "@/components/memo-approvers-field"
import { MemoAttachmentsField } from "@/components/memo-attachments-field"
import { MemoFileFields, type ChosenFiles } from "@/components/memo-file-fields"
import { PageHeader } from "@/components/page-header"
import { PeopleSelect } from "@/components/people-select"
import { isPlaced, SignatureBoxes } from "@/components/signature-boxes"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { usePdf } from "@/hooks/use-pdf"
import { employeesQuery, meQuery, Refused } from "@/lib/api"
import { useConverterInAdvance } from "@/lib/converter-files"
import { download as downloadFile } from "@/lib/excel"
import { readFile, type ReadyFile } from "@/lib/files"
import {
  memoFileQuery,
  memoPeopleQuery,
  memoQuery,
  PartlySaved,
  useDeleteMemo,
  useSaveMemo,
} from "@/lib/memo-api"
import {
  memoProblem,
  numberWithVersion,
  pathAfter,
  pathToMemo,
} from "@/lib/memo-words"

import type { EmployeeSummary, PersonLink } from "../../shared/employees"
import {
  longestNote,
  longestSubject,
  type MemoDetails,
  type MemoDraft,
  type MemoFile,
  type MemoPerson,
} from "../../shared/memos"

export function NewMemoPage() {
  return <PrepareMemo memo={null} />
}

/** The first version while it is a draft, and later the next one. */
export function PrepareMemoPage() {
  const { id = "" } = useParams()
  const { data: memo, error, refetch } = useQuery(memoQuery(id))

  if (error) {
    return (
      <>
        <PageHeader parents={[memosParent]} page="Memo" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  if (!memo) return <PrepareSkeleton />
  // Such as after it was published from here.
  if (!memo.canPrepare) {
    return <Navigate to={pathAfter(id, "published")} replace />
  }
  return <PrepareMemo key={memo.versions[0].id} memo={memo} />
}

const memosParent = { to: "/memos", label: "Memos" }

function PrepareSkeleton() {
  return (
    <>
      <PageHeader parents={[memosParent]} page="Memo" isLoading />
      <Loading>
        <FormSkeleton title="Memo" fields={3} />
        <FormSkeleton title="Who signs" fields={2} />
      </Loading>
    </>
  )
}

function PrepareMemo({ memo }: { memo: MemoDetails | null }) {
  const me = useQuery(meQuery)
  const people = useQuery(memoPeopleQuery)
  const everyone = useQuery(employeesQuery)
  useConverterInAdvance(!!me.data?.employee)
  const error =
    me.error ??
    people.error ??
    everyone.error ??
    (me.data && !me.data.employee
      ? new Refused({ error: "not_allowed" })
      : null)

  if (error) {
    return (
      <>
        <PageHeader parents={[memosParent]} page="New memo" />
        <LoadProblem
          error={error}
          retry={() =>
            Promise.all([me.refetch(), people.refetch(), everyone.refetch()])
          }
        />
      </>
    )
  }
  if (!me.data?.employee || !people.data || !everyone.data) {
    return <PrepareSkeleton />
  }
  return (
    <PrepareForm
      memo={memo}
      own={me.data.employee}
      people={people.data}
      everyone={everyone.data}
    />
  )
}

type Problems = { files?: string; approvers?: string; boxes?: string }

function PrepareForm({
  memo,
  own,
  people,
  everyone,
}: {
  memo: MemoDetails | null
  own: PersonLink
  people: MemoPerson[]
  everyone: EmployeeSummary[]
}) {
  const navigate = useNavigate()
  const version = memo?.versions[0]
  const isFirst = !version || version.version === 1
  const [ownStep, ...steps] = version?.steps ?? []
  const save = useSaveMemo()
  /** Known from the first try to save it, also when its files failed. */
  const [savedId, setSavedId] = useState(memo?.id ?? null)

  const [subject, setSubject] = useState(version?.subject ?? "")
  const [note, setNote] = useState(version?.note ?? "")
  const [role, setRole] = useState(ownStep?.role ?? "Prepared by")
  const [box, setBox] = useState(ownStep?.box ?? null)
  const [approvers, setApprovers] = useState<Approver[]>(() =>
    steps.map(({ id, person, role, box }) => ({
      key: id,
      person: person.code,
      role,
      box,
    }))
  )
  const [copied, setCopied] = useState(memo?.copied ?? [])
  const [files, setFiles] = useState<ChosenFiles>({ word: null, pdf: null })
  const [isReading, setIsReading] = useState(false)
  const [added, setAdded] = useState<ReadyFile[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [problems, setProblems] = useState<Problems>({})

  // A new Word file needs a new PDF, so the last one doesn't count then.
  const savedPdf = files.word ? null : (version?.pdf ?? null)
  const opened = useQuery({
    ...memoFileQuery(memo?.id ?? "", savedPdf?.id ?? ""),
    enabled: savedPdf !== null && !files.pdf,
  })
  const shown = files.pdf?.content ?? (savedPdf ? opened.data?.content : null)
  const { pdf, error: pdfError } = usePdf(shown ?? undefined)
  const isOpening = isReading || (!!shown && !pdf && !pdfError)

  const signers = [
    { key: "own", name: own.fullName, role, box },
    ...approvers.map(({ person, ...approver }) => ({
      ...approver,
      name:
        [...people, ...steps.map((step) => step.person)].find(
          ({ code }) => code === person
        )?.fullName ?? null,
    })),
  ]

  function change(run: () => void) {
    run()
    setProblems({})
    if (save.error) save.reset()
  }

  function run(then: (id: string) => void) {
    const draft: MemoDraft = {
      subject: subject.trim(),
      note: note.trim() || null,
      role,
      box,
      approvers: approvers.flatMap(({ person, role, box }) =>
        person ? [{ person, role, box }] : []
      ),
      copied: copied.map(({ code }) => code),
    }
    save.mutate(
      {
        id: savedId,
        draft,
        files: { ...files, added, removed },
        onSent: (sent) => {
          setRemoved((all) => all.filter((one) => one !== sent))
          setAdded((all) => all.filter((one) => one !== sent))
        },
      },
      {
        onSuccess: ({ id }) => then(id),
        onError: (error) => {
          if (error instanceof PartlySaved) setSavedId(error.id)
        },
      }
    )
  }

  function saveDraft() {
    if (!subject.trim()) {
      document.getElementById("subject")?.focus()
      return
    }
    run(() => void navigate("/memos?list=mine"))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found: Problems = {}
    if (!shown || !pdf) {
      found.files = files.word
        ? "Add a PDF from Word below."
        : "Choose a Word file."
    } else if (signers.some((one) => !isPlaced(one, pdf.pages.length))) {
      found.boxes = "Everyone who signs needs a place on the page."
    }
    if (approvers.length === 0) found.approvers = "Add at least one approver."
    setProblems(found)
    const first = found.files ? "word" : found.approvers ? "approvers" : "boxes"
    if (Object.keys(found).length > 0) {
      document.getElementById(first)?.scrollIntoView({ block: "center" })
      return
    }
    run((id) => void navigate(pathToMemo(id, "prepare", "publish")))
  }

  const attachments = (version?.attachments ?? []).filter(
    ({ id }) => !removed.includes(id)
  )
  const lastReturn = memo?.versions
    .flatMap(({ steps }) => steps)
    .find(({ status }) => status === "returned")

  return (
    <>
      <PageHeader
        parents={
          memo && !isFirst
            ? [
                memosParent,
                { to: pathToMemo(memo.id), label: memo.number ?? "Memo" },
              ]
            : [memosParent]
        }
        page={
          !memo
            ? "New memo"
            : isFirst
              ? "Draft memo"
              : `Version ${version?.version}`
        }
        title={
          memo && !isFirst ? `Prepare version ${version?.version}` : undefined
        }
        about={memo && !isFirst ? numberWithVersion(memo) : undefined}
        actions={memo?.status === "draft" && <DeleteDraft id={memo.id} />}
      />
      <Form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <FormSection title="Memo">
          <div className="sm:col-span-2">
            <FormField id="subject" label="Subject">
              <Input
                id="subject"
                placeholder="What the memo is about"
                value={subject}
                onChange={(event) =>
                  change(() => setSubject(event.target.value))
                }
                maxLength={longestSubject}
                autoComplete="off"
                required
              />
            </FormField>
          </div>
          {!isFirst && (
            <div className="sm:col-span-2">
              <FormField
                id="note"
                label="What changed"
                help={
                  lastReturn?.reason
                    ? `${lastReturn.person.fullName} returned it: ${lastReturn.reason}`
                    : "Everyone who signs reads this first."
                }
              >
                <Textarea
                  id="note"
                  placeholder="What is different from the last version"
                  value={note}
                  onChange={(event) =>
                    change(() => setNote(event.target.value))
                  }
                  maxLength={longestNote}
                  required
                />
              </FormField>
            </div>
          )}
          <div className="flex min-w-0 flex-col gap-4 sm:col-span-2">
            {memo && version?.word && !files.word && (
              <DownloadWord memoId={memo.id} file={version.word} />
            )}
            <MemoFileFields
              files={files}
              setFiles={(next) => change(() => setFiles(next))}
              setIsBusy={setIsReading}
              hasSaved={!!version?.word}
              problem={pdf ? null : problems.files}
            />
          </div>
          <MemoAttachmentsField
            saved={attachments}
            added={added}
            onAdd={(more) => change(() => setAdded((all) => [...all, ...more]))}
            onRemove={(file) =>
              change(() => {
                if ("id" in file) setRemoved((all) => [...all, file.id])
                else setAdded((all) => all.filter((one) => one !== file))
              })
            }
          />
        </FormSection>

        <FormSection title="Who signs">
          <div className="sm:col-span-2">
            <FormField
              id="role"
              label="Your role"
              help="Your own signature publishes the memo. Then the approvers sign one after another."
            >
              <RoleSelect
                id="role"
                value={role}
                onChange={(next) => change(() => setRole(next))}
              />
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField
              id="copied"
              label="Copied to (optional)"
              help="They get the memo once everyone has signed."
            >
              <PeopleSelect
                id="copied"
                people={everyone.filter(
                  ({ code, status }) => status !== "left" && code !== own.code
                )}
                selected={copied}
                onChange={(next) => change(() => setCopied(next))}
              />
            </FormField>
          </div>
          <MemoApproversField
            people={people}
            approvers={approvers}
            onChange={(next) => change(() => setApprovers(next))}
            problem={problems.approvers}
          />
        </FormSection>

        <FormSection title="Check the pages, and place the signatures">
          {pdf ? (
            <SignatureBoxes
              pdf={pdf}
              signers={signers}
              onPlace={(key, next) =>
                change(() => {
                  if (key === "own") setBox(next)
                  else {
                    setApprovers((all) =>
                      all.map((one) =>
                        one.key === key ? { ...one, box: next } : one
                      )
                    )
                  }
                })
              }
              problem={problems.boxes}
            />
          ) : opened.error ? (
            <div className="col-span-full">
              <LoadProblem error={opened.error} retry={opened.refetch} />
            </div>
          ) : savedPdf || files.pdf ? (
            <Loading className="col-span-full">
              <Skeleton className="aspect-[1/1.414] w-full max-w-3xl" />
            </Loading>
          ) : (
            <p className="col-span-full text-sm text-muted-foreground">
              The pages appear here once you have chosen a Word file.
            </p>
          )}
        </FormSection>

        <FormButtons problem={memoProblem(save.error)} cancelTo="/memos">
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending || isReading}
            onClick={saveDraft}
          >
            Save draft
          </Button>
          <Button type="submit" disabled={save.isPending || isOpening}>
            {save.isPending ? "Saving…" : "Sign and publish"}
          </Button>
        </FormButtons>
      </Form>
    </>
  )
}

/** The initiator edits the last Word file for the next version. */
function DownloadWord({ memoId, file }: { memoId: string; file: MemoFile }) {
  const [isBusy, setIsBusy] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  async function download() {
    setIsBusy(true)
    setHasFailed(false)
    try {
      const { name, content } = await readFile(
        `${pathToMemo(memoId)}/files`,
        file.id
      )
      downloadFile(content, name)
    } catch {
      setHasFailed(true)
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-sm">
        The Word file now: <span className="break-all">{file.name}</span>
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={isBusy}
        onClick={() => void download()}
      >
        <DownloadIcon />
        Download it to edit
      </Button>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {hasFailed && "Not downloaded. Check your connection, then try again."}
      </p>
    </div>
  )
}

function DeleteDraft({ id }: { id: string }) {
  const navigate = useNavigate()
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending, reset } = useDeleteMemo(id)

  return (
    <>
      <Button variant="outline" onClick={() => setIsAsking(true)}>
        <Trash2Icon />
        Delete draft
      </Button>
      <AskDialog
        isOpen={isAsking}
        close={() => {
          setIsAsking(false)
          reset()
        }}
        title="Delete this draft?"
        yes="Delete draft"
        problem={memoProblem(error)}
        isPending={isPending}
        onYes={() =>
          mutate(undefined, { onSuccess: () => navigate("/memos?list=mine") })
        }
      >
        Its files are deleted too. Nobody else has seen it.
      </AskDialog>
    </>
  )
}
