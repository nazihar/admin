import { Fragment, useEffect, useRef, useState, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, DownloadIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { Navigate, useLocation, useNavigate, useParams } from "react-router"

import { AttachmentBar, AttachmentView } from "@/components/attachment-view"
import { DocumentTabs } from "@/components/document-tabs"
import { DownloadMemoFile } from "@/components/download-memo-file"
import { AskDialog } from "@/components/ask-dialog"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { MemoAttachmentsField } from "@/components/memo-attachments-field"
import { MemoDocument } from "@/components/memo-document"
import {
  ComingPages,
  PagesCard,
  PdfPicker,
  WordDrop,
  WordPicker,
} from "@/components/memo-pages-card"
import { MemoReturnedCard } from "@/components/memo-returned-card"
import { MemoSignersField } from "@/components/memo-signers-field"
import { PageHeader } from "@/components/page-header"
import { PeopleSelect } from "@/components/people-select"
import { PrepareBar } from "@/components/prepare-bar"
import { ReviewMarks } from "@/components/review-marks"
import { SignatureBoxes } from "@/components/signature-boxes"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  barFor,
  WordButtons,
  WordNote,
  type Sketch,
} from "@/components/word-sketch"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAutosave } from "@/hooks/use-autosave"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useMemoFiles } from "@/hooks/use-memo-files"
import { useOpenedFile } from "@/hooks/use-opened-file"
import { useMemoReview, type MemoReview } from "@/hooks/use-memo-review"
import { usePdf } from "@/hooks/use-pdf"
import { employeesQuery, meQuery, Refused } from "@/lib/api"
import { useConverterInAdvance } from "@/lib/converter-files"
import { type ReadyFile } from "@/lib/files"
import { formatCount } from "@/lib/format"
import {
  lastSignersQuery,
  memoFileQuery,
  memoPeopleQuery,
  memoQuery,
  useDeleteMemo,
  useSaveMemo,
} from "@/lib/memo-api"
import {
  isPlaced,
  listWords,
  missingIn,
  subjectFrom,
  type DraftPart,
  type Signer,
} from "@/lib/memo-draft"
import { memoProblem, pathAfter, pathToMemo } from "@/lib/memo-words"
import type { EmployeeSummary, PersonLink } from "../../shared/employees"
import {
  longestNote,
  longestSubject,
  type MemoDetails,
  type MemoDraft,
  type MemoPerson,
  type MemoVersion,
} from "../../shared/memos"

export function NewMemoPage() {
  return <PrepareMemo memo={null} />
}

/** The first version while it is a draft, and later the next one. */
export function PrepareMemoPage() {
  const { id = "" } = useParams()
  const {
    data: memo,
    error,
    refetch,
    isFetchedAfterMount,
  } = useQuery(memoQuery(id))

  if (error) {
    return (
      <>
        <PageHeader parents={[memosParent]} page="Memo" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  // What was loaded before can be older than what someone saved since, and the
  // page would save that again.
  if (!memo || !isFetchedAfterMount) return <PrepareSkeleton />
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
  const props = {
    own: me.data.employee,
    people: people.data,
    everyone: everyone.data,
  }
  return memo && memo.versions[0].version > 1 ? (
    <PrepareNext memo={memo} {...props} />
  ) : (
    <PrepareForm memo={memo} {...props} />
  )
}

/** For a later version, with what people wrote on the last one. */
function PrepareNext(props: FormProps & { memo: MemoDetails }) {
  const [memo] = useState(props.memo)
  const last = memo.versions.find(({ publishedAt }) => publishedAt)!
  // They read it here. They answer it on the page of the memo.
  const review = useMemoReview({ ...memo, canMark: false }, last)
  return <PrepareForm {...props} last={{ version: last, review }} />
}

type FormProps = {
  memo: MemoDetails | null
  own: PersonLink
  people: MemoPerson[]
  everyone: EmployeeSummary[]
}

type Approver = Pick<Signer, "key" | "person" | "role" | "box">

const firstRole = "Prepared by"

function PrepareForm({
  memo: current,
  own,
  people,
  everyone,
  last,
}: FormProps & { last?: { version: MemoVersion; review: MemoReview } }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { pathname, search } = useLocation()
  // From here on, this page knows more than the server.
  const [memo] = useState(current)
  const version = memo?.versions[0]
  const [ownStep, ...steps] = version?.steps ?? []

  const [savedId, setSavedId] = useState(memo?.id ?? null)
  const id = useRef(savedId)
  /** What the server has of the files that were added here, with their IDs. */
  const sent = useRef(new Map<ReadyFile, string>())
  const attached = useRef(new Set<ReadyFile>())
  /** The IDs of attachments that the server has removed. */
  const gone = useRef(new Set<string>())

  const [subject, setSubject] = useState(version?.subject ?? "")
  /** The last subject that came from a file, which another file can change. */
  const [fromFile, setFromFile] = useState<string | null>(null)
  const [note, setNote] = useState(version?.note ?? "")
  const [role, setRole] = useState(ownStep?.role ?? firstRole)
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
  const [added, setAdded] = useState<ReadyFile[]>([])
  const [removed, setRemoved] = useState<string[]>([])

  const [chosenView, setChosenView] = useState<"new" | "last" | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [wantsPdf, setWantsPdf] = useState(false)
  /** Whether someone tried to publish it, so what is missing turns red. */
  const [isChecked, setIsChecked] = useState(false)
  const [isGoing, setIsGoing] = useState(false)
  const [isNothing, setIsNothing] = useState(false)
  const [opened, setOpened] = useState<string[]>([])
  const isWide = useMediaQuery("(min-width: 1024px)")
  const isTouch = useMediaQuery("(pointer: coarse)")

  const { mutateAsync } = useSaveMemo()
  const autosave = useAutosave(save, () =>
    queryClient.invalidateQueries({ queryKey: ["memos"] })
  )
  const sketch = localStorage.getItem("sketch") as Sketch | null
  const isTemplate = !!sketch?.startsWith("t")
  const files = useMemoFiles(({ word, pdf }) => {
    // Someone can read an attachment until the PDF is there.
    if (pdf) setChosenView("new")
    else setView("new")
    setWantsPdf(false)
    // Its PDF comes later, and by then the subject can be a different one.
    if (word && !pdf && !last && (!subject.trim() || subject === fromFile)) {
      const next = subjectFrom(word.about.name)
      setSubject(next)
      setFromFile(next)
    }
    autosave.markChanged()
  })
  const { word, pdf: ownPdf } = files.files
  const isNewFile =
    !!last &&
    (word !== null ||
      ownPdf !== null ||
      version?.word?.id !== last.version.word?.id ||
      version?.pdf?.id !== last.version.pdf?.id)
  const view = chosenView ?? (isNewFile ? "new" : "last")

  // A new Word file needs a new PDF, so the last one doesn't count then.
  const savedPdf = word ? null : (version?.pdf ?? null)
  const savedFile = useQuery({
    ...memoFileQuery(memo?.id ?? "", savedPdf?.id ?? ""),
    enabled: savedPdf !== null && !ownPdf,
  })
  const {
    pdf,
    error: pdfError,
    sizesBefore,
  } = usePdf(
    ownPdf?.content ?? (savedPdf ? savedFile.data?.content : undefined)
  )
  const hasPdf = ownPdf !== null || savedPdf !== null
  const pages = ownPdf?.pages ?? pdf?.pages.length ?? null
  const wordName = word?.about.name ?? version?.word?.name ?? null

  const known = [...people, ...steps.map((step) => step.person)]
  const signers: Signer[] = [
    {
      key: "own",
      person: own.code,
      name: isTemplate ? "The writer" : own.fullName,
      role,
      box,
      isOwn: true,
      isGone: false,
    },
    ...approvers.map((one) => ({
      ...one,
      name:
        (sketch === "tchange" && one.person === "NZ-0002" && "Gita Mockup") ||
        known.find(({ code }) => code === one.person)?.fullName ||
        one.person,
      isOwn: false,
      isGone:
        !people.some(({ code }) => code === one.person) ||
        (sketch === "tchange" && one.person === "NZ-0002"),
    })),
  ]
  const firstOpen = signers.find(
    (one) => !one.isGone && pages !== null && !isPlaced(one, pages)
  )
  const active = signers.find(({ key }) => key === chosen) ?? firstOpen ?? null
  const missing = missingIn({
    hasWord: wordName !== null,
    // While it opens, it isn't missing.
    pages: pages ?? (hasPdf ? Infinity : null),
    subject,
    note: last ? note : null,
    signers,
  })
  const problemOf = (part: DraftPart) => {
    const words = missing.filter((one) => one.part === part)
    return isChecked && words.length > 0
      ? `Still missing: ${listWords(words.map(({ words }) => words))}.`
      : null
  }
  const attachments = (version?.attachments ?? []).filter(
    ({ id }) => !removed.includes(id)
  )
  const shownFiles = [
    ...attachments,
    ...added.map(({ about }) => ({ id: about.fingerprint, ...about })),
  ]
  const { file: openedFile, open: openFile, place } = useOpenedFile(shownFiles)
  /** The memo itself, also when an attachment is open. */
  function setView(next: "new" | "last") {
    setChosenView(next)
    openFile(null)
  }
  const lastSigners = useQuery({ ...lastSignersQuery, enabled: !last })

  /** There is nothing to save as long as someone only looks at the page. */
  const isEmpty =
    !subject.trim() &&
    role === firstRole &&
    approvers.length + copied.length + added.length === 0 &&
    !word &&
    !ownPdf

  async function save() {
    if (!id.current && isEmpty) return
    const isNew = (file: ReadyFile) => !sent.current.has(file)
    const draft: MemoDraft = {
      subject: subject.trim(),
      note: note.trim() || null,
      role,
      box,
      // The server refuses those who can't sign, and then nothing is saved.
      approvers: signers.flatMap(({ isOwn, isGone, person, role, box }) =>
        isOwn || isGone ? [] : [{ person, role, box }]
      ),
      copied: copied.map(({ code }) => code),
    }
    // Someone can remove a file while it is still being sent.
    const dropped = [...sent.current].flatMap(([file, fileId]) =>
      attached.current.has(file) && !added.includes(file) ? [fileId] : []
    )
    await mutateAsync({
      id: id.current,
      draft,
      files: {
        word: word && isNew(word) ? word : null,
        pdf: ownPdf && isNew(ownPdf) ? ownPdf : null,
        added: added.filter(isNew),
        removed: [...removed, ...dropped].filter(
          (one) => !gone.current.has(one)
        ),
      },
      onAdded: (next) => {
        id.current = next
        setSavedId(next)
      },
      onSent: (file, fileId) => {
        if (typeof file === "string") gone.current.add(file)
        else sent.current.set(file, fileId)
      },
    })
  }

  // A file that lands beside the drop area would open instead of this page.
  useEffect(() => {
    const refuse = (event: DragEvent) => {
      if (event.defaultPrevented) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none"
    }
    window.addEventListener("dragover", refuse)
    window.addEventListener("drop", refuse)
    return () => {
      window.removeEventListener("dragover", refuse)
      window.removeEventListener("drop", refuse)
    }
  }, [])

  // The page stays as it is, but reloading it opens the draft.
  useEffect(() => {
    if (savedId && pathname === "/memos/new" && !search) {
      const path = pathToMemo(savedId, "prepare")
      window.history.replaceState(window.history.state, "", path)
    }
  }, [savedId, pathname, search])

  function change(run: () => void) {
    run()
    setIsNothing(false)
    autosave.markChanged()
  }

  const goToPart = (part: DraftPart) =>
    // What just opened has to be there first.
    setTimeout(() =>
      document
        .getElementById(`part-${part}`)
        ?.scrollIntoView({ block: "start", behavior: "smooth" })
    )

  function choosePlace(key: string) {
    setChosen(key)
    setView("new")
    if (!isWide) goToPart("pages")
  }

  async function saveDraft() {
    if (!savedId && isEmpty) return setIsNothing(true)
    setIsGoing(true)
    try {
      await autosave.saveNow()
      void navigate("/memos?list=mine")
    } catch {
      // The bar says why.
      setIsGoing(false)
    }
  }

  async function publish() {
    if (missing.length > 0) {
      const [{ part }] = missing
      setIsChecked(true)
      if (part === "pages" || part === "files") setView("new")
      setOpened((all) => [...all, part])
      goToPart(part)
      return
    }
    if (files.isBusy) return goToPart("pages")
    setIsGoing(true)
    try {
      await autosave.saveNow()
      // The drawer shows everyone as they are now.
      await queryClient.fetchQuery(memoQuery(id.current!))
      void navigate(pathToMemo(id.current!, "prepare", "publish"))
    } catch {
      // The bar says why.
    }
    setIsGoing(false)
  }

  const isReady = missing.length === 0 && !files.isBusy && pages !== null
  const barWords = isNothing
    ? "There is nothing to save yet"
    : isReady
      ? "Ready to sign and publish"
      : wordName === null && isEmpty
        ? "Start with your Word file"
        : files.isBusy && missing.every(({ part }) => part === "files")
          ? "Your file isn't ready yet"
          : missing.length > 0
            ? `Still missing: ${listWords(missing.map(({ words }) => words))}`
            : "Opening the pages…"

  const placeWords = isTouch ? "Tap the page" : "Click the page"
  const isWaiting = files.isBusy || (hasPdf && !pdf)
  const hint = !pdf
    ? isWaiting
      ? "You can fill in the rest meanwhile"
      : null
    : active
      ? `${isTouch ? "Tap" : "Click"} the place where ${active.isOwn ? "you sign" : `${active.name} signs`}`
      : isNewFile
        ? "Check that the signature boxes are still in the right place"
        : "Drag a box to move it, or its corner to change its size"

  const pdfHelp = (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-3">
      <p className="min-w-0 flex-1 basis-56 text-muted-foreground">
        {files.isConvertible
          ? "In Word, use Save as, then PDF, and choose that file here."
          : "This device can't turn the file into a PDF. In Word, use Save as, then PDF, and choose that file here. Or use a computer."}
      </p>
      <PdfPicker files={files} variant="outline">
        Choose PDF
      </PdfPicker>
    </div>
  )
  const wrongPages = (
    <Button
      type="button"
      variant="outline"
      aria-expanded={wantsPdf}
      // It keeps its place in the row while there are no pages yet.
      disabled={!hasPdf}
      onClick={() => setWantsPdf(!wantsPdf)}
    >
      Pages look wrong?
    </Button>
  )
  const hasFilesCard = !isWide || !!last
  const pageParts = (
    <>
      {wantsPdf && pdfHelp}
      {!hasFilesCard && hasPdf && files.pdfProblem && (
        <FieldError>{files.pdfProblem}</FieldError>
      )}
      {pdf ? (
        <SignatureBoxes
          pdf={pdf}
          signers={signers}
          active={active?.key ?? null}
          onPlace={(key, next, isClick) => {
            if (isClick) setChosen(null)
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
          }}
        />
      ) : (savedFile.error ?? pdfError) && hasPdf ? (
        <LoadProblem
          error={(savedFile.error ?? pdfError)!}
          retry={savedFile.refetch}
        />
      ) : (
        <ComingPages files={files} isWaiting={isWaiting} sizes={sizesBefore}>
          {!hasFilesCard && (files.wordProblem || files.pdfProblem) && (
            <FieldError>{files.wordProblem ?? files.pdfProblem}</FieldError>
          )}
          {!wantsPdf && (last ? files.isConvertible : isWide) ? (
            pdfHelp
          ) : (
            <p className="text-center text-muted-foreground">
              The pages appear here once {wordName ? "the PDF" : "your file"} is
              there.
            </p>
          )}
        </ComingPages>
      )}
    </>
  )

  const subjectPart = (
    <Part part="subject">
      <FormField
        id="subject"
        label="Subject"
        help={
          isTemplate
            ? "Also the name of the template. Writers can change it in their memo."
            : subject && subject === fromFile
              ? "Taken from the file's name. Change it if needed."
              : !last && !wordName
                ? "Filled in from the file's name. You can change it."
                : undefined
        }
        problem={problemOf("subject")}
      >
        <Input
          id="subject"
          placeholder="What the memo is about"
          value={subject}
          onChange={(event) => change(() => setSubject(event.target.value))}
          maxLength={longestSubject}
          autoComplete="off"
        />
      </FormField>
    </Part>
  )
  const signersPart = (
    <Part part="signers">
      <h2 className="font-medium">Who signs, in this order</h2>
      <MemoSignersField
        signers={signers}
        people={people}
        pages={pdf ? pages : null}
        active={active?.key ?? null}
        placeWords={placeWords}
        problem={problemOf("signers")}
        onAdd={(person, role) => {
          change(() =>
            setApprovers((all) => [
              ...all,
              { key: crypto.randomUUID(), person, role, box: null },
            ])
          )
          if (!pdf) return
          setView("new")
          if (!isWide) goToPart("pages")
        }}
        onChange={(key, person, role) =>
          change(() => {
            if (key === "own") setRole(role)
            else {
              setApprovers((all) =>
                all.map((one) =>
                  one.key === key ? { ...one, person, role } : one
                )
              )
            }
          })
        }
        onMove={(key, by) =>
          change(() =>
            setApprovers((all) => {
              const index = all.findIndex((one) => one.key === key)
              const next = [...all]
              const [moved] = next.splice(index, 1)
              next.splice(index + by, 0, moved)
              return next
            })
          )
        }
        onRemove={(key) =>
          change(() =>
            setApprovers((all) => all.filter((one) => one.key !== key))
          )
        }
        onPlace={choosePlace}
        onRepeat={
          approvers.length === 0 && lastSigners.data
            ? () =>
                change(() => {
                  const { role, approvers } = lastSigners.data!
                  setRole(role)
                  setApprovers(
                    approvers.map((one) => ({
                      ...one,
                      key: crypto.randomUUID(),
                      box: null,
                    }))
                  )
                })
            : undefined
        }
      />
    </Part>
  )
  const attachmentsPart = (
    <Part>
      <MemoAttachmentsField
        saved={attachments}
        added={added}
        onAdd={(more) =>
          change(() => {
            for (const file of more) attached.current.add(file)
            setAdded((all) => [...all, ...more])
          })
        }
        onRemove={(file) =>
          change(() => {
            if ("id" in file) setRemoved((all) => [...all, file.id])
            else setAdded((all) => all.filter((one) => one !== file))
          })
        }
      />
    </Part>
  )
  const copiedPart = (
    <Part>
      <FormField
        id="copied"
        label="Copied to"
        help="Optional. They get the memo once everyone has signed."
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
    </Part>
  )

  /** A later version mostly keeps the rest, so that is folded up. */
  const kept = (part: string, name: string, words: string) => (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-muted-foreground">{name}</span>
        <span className="break-words">{words}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Change ${name.toLowerCase()}`}
        onClick={() => setOpened((all) => [...all, part])}
      >
        Change
      </Button>
    </div>
  )
  const isOpen = (part: string) =>
    opened.includes(part) ||
    (part === "signers" && signers.some(({ isGone }) => isGone))
  const keptParts = (
    [
      ["subject", "Subject", subject, subjectPart],
      [
        "signers",
        "Who signs",
        signers.map(({ isOwn, name }) => (isOwn ? "You" : name)).join(", "),
        signersPart,
      ],
      [
        "attachments",
        "Attachments",
        [...attachments, ...added.map(({ about }) => about)]
          .map(({ name }) => name)
          .join(", ") || "None",
        attachmentsPart,
      ],
      [
        "copied",
        "Copied to",
        copied.map(({ fullName }) => fullName).join(", ") || "Nobody",
        copiedPart,
      ],
    ] as const
  ).map(([part, name, words, content]) => ({
    part,
    name,
    words,
    content,
    isOpen: isOpen(part),
  }))

  const filesProblem =
    files.wordProblem ?? files.pdfProblem ?? problemOf("files")
  const filesPart = last ? (
    <Part part="files">
      <h2 className="font-medium">1. Change the Word file</h2>
      {isNewFile && wordName ? (
        <p className="flex items-start gap-1.5 text-green-700 dark:text-green-400">
          <CheckIcon className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-all">{wordName}</span>
        </p>
      ) : (
        <p className="text-muted-foreground">
          Download it, change it in Word, then add it here.
          {!files.isConvertible && " This device needs it as a PDF too."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!isNewFile && memo && version?.word && (
          <DownloadMemoFile memoId={memo.id} file={version.word} />
        )}
        <WordPicker files={files} variant={isNewFile ? "outline" : "default"}>
          {isNewFile ? "Replace" : "Add the changed file"}
        </WordPicker>
        {!files.isConvertible && (
          <PdfPicker files={files} variant="outline">
            {ownPdf ? "Replace PDF" : "Add PDF"}
          </PdfPicker>
        )}
      </div>
      {filesProblem && <FieldError>{filesProblem}</FieldError>}
    </Part>
  ) : sketch ? (
    <Part part="files">
      <h2 className="font-medium">Document</h2>
      <p className="break-all">{wordName}</p>
      <p className="text-muted-foreground">
        To change the text, open this {isTemplate ? "template" : "draft"} on a
        computer and use Edit in Word. Or add the changed Word file and its PDF
        here.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline">
          <DownloadIcon />
          Download
        </Button>
        <Button type="button" variant="outline">
          <UploadIcon />
          Add changed files
        </Button>
      </div>
    </Part>
  ) : (
    <Part part="files">
      <h2 className="font-medium">Files</h2>
      {!files.isConvertible && (
        <p className="text-muted-foreground">
          A phone can't turn Word into a PDF, so add both here. On a computer
          the Word file is enough.
        </p>
      )}
      <div className="flex flex-col divide-y">
        <FileRow
          name={wordName ?? "Word file"}
          about={wordName ? "Word file" : ".docx, up to 10 MB"}
        >
          <WordPicker files={files} variant={wordName ? "outline" : "default"}>
            {wordName ? "Replace" : "Choose"}
          </WordPicker>
        </FileRow>
        {(!files.isConvertible || (wordName && !files.isBusy)) && (
          <FileRow
            name={ownPdf?.about.name ?? savedPdf?.name ?? "The same as a PDF"}
            about={
              pages !== null && hasPdf
                ? `PDF, ${formatCount(pages, "page", "pages")}`
                : "Saved from Word"
            }
          >
            <PdfPicker files={files} variant="outline">
              {hasPdf ? "Replace" : "Choose"}
            </PdfPicker>
          </FileRow>
        )}
      </div>
      {filesProblem && <FieldError>{filesProblem}</FieldError>}
    </Part>
  )

  const attachment = openedFile && {
    memoId: savedId,
    file: openedFile,
    content: added.find(({ about }) => about.fingerprint === openedFile.id)
      ?.content,
  }
  const tabs = shownFiles.length > 0 && (
    <DocumentTabs
      files={shownFiles}
      opened={openedFile?.id ?? null}
      onOpen={openFile}
    />
  )
  const pagesPart = attachment ? (
    <PagesCard tabs={tabs} header={<AttachmentBar {...attachment} />}>
      <AttachmentView key={attachment.file.id} {...attachment} />
    </PagesCard>
  ) : last ? (
    <PagesCard
      tabs={tabs}
      header={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            aria-label="Which version"
            variant="outline"
            spacing={0}
            value={[view]}
            onValueChange={([next]) =>
              next && setView(next === "last" ? "last" : "new")
            }
          >
            <ToggleGroupItem value="new">
              Version {version?.version}
            </ToggleGroupItem>
            <ToggleGroupItem value="last">
              Version {last.version.version} with comments
            </ToggleGroupItem>
          </ToggleGroup>
          {view === "new" && isNewFile && files.isConvertible && wrongPages}
        </div>
      }
      hint={view === "new" ? hint : null}
      isHintStrong={pdf !== undefined && (active !== null || isNewFile)}
    >
      {view === "new" ? (
        pageParts
      ) : (
        <MemoDocument memo={memo!} version={last.version}>
          {(page) => (
            <ReviewMarks
              review={last.review}
              page={page}
              canMove
              isWide={false}
              onOpen={last.review.choose}
              onSaved={() => {}}
            />
          )}
        </MemoDocument>
      )}
    </PagesCard>
  ) : isWide && !wordName ? (
    tabs ? (
      <PagesCard tabs={tabs}>
        <WordDrop files={files} problem={filesProblem} isInCard />
      </PagesCard>
    ) : (
      <WordDrop files={files} problem={filesProblem} isTemplate={isTemplate} />
    )
  ) : isWide || hasPdf || tabs || (files.isBusy && files.isConvertible) ? (
    <PagesCard
      tabs={tabs}
      header={
        isWide ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0">
              <span className="font-medium break-all">{wordName}</span>{" "}
              {pages !== null && (
                <span className="whitespace-nowrap text-muted-foreground">
                  {formatCount(pages, "page", "pages")}
                </span>
              )}
            </p>
            {sketch ? (
              <WordButtons state={sketch} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <WordPicker files={files} variant="outline">
                  Replace
                </WordPicker>
                {wrongPages}
              </div>
            )}
          </div>
        ) : (
          <h2 className="font-medium">Pages</h2>
        )
      }
      hint={sketch ? null : hint}
      isHintStrong={pdf !== undefined && active !== null}
      problem={isWide ? problemOf("files") : null}
    >
      {sketch && isWide && <WordNote state={sketch} />}
      {pageParts}
    </PagesCard>
  ) : null

  const returned = last?.version.steps.find(
    ({ status }) => status === "returned"
  )
  const returnedPart = last && returned && (
    <MemoReturnedCard
      step={returned}
      marks={(last.review.marks ?? []).filter(
        (mark) =>
          mark.isShared &&
          !mark.resolved &&
          mark.version === last.version.version
      )}
      chosen={last.review.chosen}
      onGoTo={(mark) => {
        setView("last")
        last.review.goTo(mark)
      }}
    />
  )
  const nextParts = last && (
    <>
      {filesPart}
      <Part part="note">
        <FormField
          id="note"
          label="2. Say what changed"
          problem={problemOf("note")}
        >
          <Textarea
            id="note"
            placeholder="What is different from the last version"
            value={note}
            onChange={(event) => change(() => setNote(event.target.value))}
            maxLength={longestNote}
          />
        </FormField>
      </Part>
      {keptParts
        .filter(({ isOpen }) => isOpen)
        .map(({ part, content }) => (
          <Fragment key={part}>{content}</Fragment>
        ))}
      {keptParts.some(({ isOpen }) => !isOpen) && (
        <Part>
          <h2 className="font-medium">Stays as before</h2>
          <div className="flex flex-col divide-y">
            {keptParts
              .filter(({ isOpen }) => !isOpen)
              .map(({ part, name, words }) => (
                <Fragment key={part}>{kept(part, name, words)}</Fragment>
              ))}
          </div>
        </Part>
      )}
    </>
  )
  const pagesPlace = (
    <div id="part-pages" data-steady className="min-w-0 scroll-mt-16">
      <div ref={place} />
      {pagesPart}
    </div>
  )

  return (
    <>
      <PageHeader
        parents={
          memo && last
            ? [
                memosParent,
                { to: pathToMemo(memo.id), label: memo.number ?? "Memo" },
              ]
            : isTemplate
              ? [
                  { to: "/settings", label: "Settings" },
                  { to: "/settings/memos", label: "Memo templates" },
                ]
              : [memosParent]
        }
        page={
          last
            ? `Version ${version?.version}`
            : isTemplate
              ? sketch === "tchange"
                ? subject
                : "New template"
              : memo && !sketch
                ? "Draft memo"
                : "New memo"
        }
        title={last ? `Prepare version ${version?.version}` : undefined}
        about={
          memo && last
            ? `${last.version.subject} · ${memo.number}`
            : sketch && !isTemplate
              ? sketch === "again"
                ? "From your memo NZ/MEMO/2026/0021"
                : "From the template Monthly internet bill"
              : undefined
        }
        actions={
          isTemplate
            ? sketch === "tchange" && (
                <Button variant="outline">
                  <Trash2Icon />
                  Delete template
                </Button>
              )
            : savedId &&
              !last && (
                <DeleteDraft
                  id={savedId}
                  stop={autosave.stop}
                  goOn={autosave.goOn}
                />
              )
        }
      />
      {isWide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-4">
          {pagesPlace}
          <div className="flex min-w-0 flex-col gap-4">
            {last ? (
              <>
                {returnedPart}
                {nextParts}
              </>
            ) : (
              <>
                {subjectPart}
                {signersPart}
                {attachmentsPart}
                {copiedPart}
              </>
            )}
          </div>
        </div>
      ) : last ? (
        <div className="flex min-w-0 flex-col gap-4">
          {returnedPart}
          {pagesPlace}
          {nextParts}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {filesPart}
          {subjectPart}
          {signersPart}
          {pagesPart && pagesPlace}
          {attachmentsPart}
          {copiedPart}
        </div>
      )}
      <PrepareBar
        words={sketch ? barFor[sketch] : barWords}
        isReady={sketch ? ["saved", "tready"].includes(sketch) : isReady}
        isSaving={autosave.isSaving}
        savedAt={autosave.savedAt}
        problem={memoProblem(autosave.error)}
        isGoing={isGoing}
        onSaveDraft={() => void saveDraft()}
        onPublish={() => void publish()}
        isTemplate={isTemplate}
      />
    </>
  )
}

/** One card of the page, which can be gone to when something is missing. */
function Part({ part, children }: { part?: DraftPart; children: ReactNode }) {
  return (
    <Card id={part && `part-${part}`} className="scroll-mt-16">
      <CardContent className="flex min-w-0 flex-col gap-3">
        {children}
      </CardContent>
    </Card>
  )
}

const FileRow = ({
  name,
  about,
  children,
}: {
  name: string
  about: string
  children: ReactNode
}) => (
  <div className="flex items-center justify-between gap-3 py-2.5">
    <div className="flex min-w-0 flex-col">
      <span className="break-all">{name}</span>
      <span className="text-xs text-muted-foreground">{about}</span>
    </div>
    {children}
  </div>
)

function DeleteDraft({
  id,
  stop,
  goOn,
}: {
  id: string
  /** Otherwise the page would save it again. */
  stop: () => Promise<void>
  goOn: () => void
}) {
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
          void stop().then(() =>
            mutate(undefined, {
              onSuccess: () => navigate("/memos?list=mine"),
              onError: goOn,
            })
          )
        }
      >
        Its files are deleted too. Nobody else has seen it.
      </AskDialog>
    </>
  )
}
