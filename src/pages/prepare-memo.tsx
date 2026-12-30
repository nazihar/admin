import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, CopyIcon, PencilLineIcon, Trash2Icon } from "lucide-react"
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router"

import { AttachmentBar, AttachmentView } from "@/components/attachment-view"
import { DocumentTabs } from "@/components/document-tabs"
import { DownloadMemoFile } from "@/components/download-memo-file"
import { AskDialog } from "@/components/ask-dialog"
import { FormField } from "@/components/form-field"
import { LoadProblem } from "@/components/load-problem"
import { DeleteTemplate, LeaveTemplate } from "@/components/leave-template"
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
import { useLeave } from "@/components/modal"
import { PageHeader } from "@/components/page-header"
import { PeopleSelect } from "@/components/people-select"
import { PrepareBar } from "@/components/prepare-bar"
import { ReviewMarks } from "@/components/review-marks"
import { SignatureBoxes } from "@/components/signature-boxes"
import {
  EditInWord,
  PagesNote,
  WordButtons,
  WordNote,
} from "@/components/word-editing"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAutosave } from "@/hooks/use-autosave"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useMemoFiles } from "@/hooks/use-memo-files"
import { useOpenedFile } from "@/hooks/use-opened-file"
import { useWordEditing } from "@/hooks/use-word-editing"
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
  memoTemplatesQuery,
  templatePeopleQuery,
  useDeleteMemo,
  useSaveMemo,
  useSaveTemplate,
} from "@/lib/memo-api"
import {
  isPlaced,
  listWords,
  missingIn,
  subjectFrom,
  type DraftPart,
  type Signer,
} from "@/lib/memo-draft"
import { memoKindWords } from "@/lib/memo-kinds"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { memoProblem, pathAfter, pathToMemo } from "@/lib/memo-words"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { EmployeeSummary, PersonLink } from "../../shared/employees"
import {
  longestNote,
  longestSubject,
  memoKinds,
  type MemoDetails,
  type MemoKind,
  type MemoDraft,
  type MemoFile,
  type MemoPerson,
  type MemoVersion,
} from "../../shared/memos"

export function NewMemoPage() {
  return <PrepareMemo memo={null} />
}

/** The first version while it is a draft, and later the next one. */
export function PrepareMemoPage() {
  const { id = "" } = useParams()
  return <PrepareSaved id={id} />
}

/** What a page needs to prepare a template instead of a memo. */
export type TemplateUse = {
  /** The one that someone changes. Empty for a new one. */
  id: string | null
  /** They left it before without saving it. */
  isResumed: boolean
  /** For the drawer that fills it in from a memo. */
  editing?: RefObject<Editing | null>
}
export type Editing = {
  draftId: () => string | null
  stop: () => Promise<void>
  goOn: () => void
}

const templateParents = [
  { to: "/settings", label: "Settings" },
  { to: "/settings/memos", label: "Memo templates" },
]
export const parentsFor = (template?: TemplateUse) =>
  template ? templateParents : [memosParent]

/** Goes on with a draft that the server has. */
export function PrepareSaved({
  id,
  template,
}: {
  id: string
  template?: TemplateUse
}) {
  const parents = parentsFor(template)
  const page = template ? "Template" : "Memo"
  const {
    data: memo,
    error,
    refetch,
    isFetchedAfterMount,
  } = useQuery(memoQuery(id))

  if (error) {
    return (
      <>
        <PageHeader parents={parents} page={page} />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  // What was loaded before can be older than what someone saved since, and the
  // page would save that again.
  if (!memo || !isFetchedAfterMount) {
    return <PrepareSkeleton template={template} />
  }
  // Such as after it was published from here.
  if (!memo.canPrepare) {
    return <Navigate to={pathAfter(id, "published")} replace />
  }
  return (
    <PrepareMemo key={memo.versions[0].id} memo={memo} template={template} />
  )
}

const memosParent = { to: "/memos", label: "Memos" }

export function PrepareSkeleton({ template }: { template?: TemplateUse }) {
  return (
    <>
      <PageHeader
        parents={parentsFor(template)}
        page={template ? "Template" : "Memo"}
        isLoading
      />
      <Loading>
        <FormSkeleton title={template ? "Template" : "Memo"} fields={3} />
        <FormSkeleton title="Who signs" fields={2} />
      </Loading>
    </>
  )
}

export function PrepareMemo({
  memo,
  template,
}: {
  memo: MemoDetails | null
  template?: TemplateUse
}) {
  const me = useQuery(meQuery)
  const people = useQuery(template ? templatePeopleQuery : memoPeopleQuery)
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
        <PageHeader
          parents={parentsFor(template)}
          page={template ? "Template" : "New memo"}
        />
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
    return <PrepareSkeleton template={template} />
  }
  const props = {
    template,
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
  template?: TemplateUse
}

type Approver = Pick<Signer, "key" | "person" | "role" | "box">

const firstRole = "Prepared by"

function PrepareForm({
  memo: current,
  own,
  people,
  everyone,
  template,
  last,
}: FormProps & { last?: { version: MemoVersion; review: MemoReview } }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { pathname, search } = useLocation()
  // From here on, this page knows more than the server.
  const [memo] = useState(current)
  const version = memo?.versions[0]
  const [ownStep, ...steps] = version?.steps ?? []

  const isTemplate = template !== undefined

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
  const [kind, setKind] = useState<MemoKind>(version?.kind ?? "sign")
  /** Whether people sign on the pages here. */
  const hasBoxes = kind === "sign"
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
  /** What someone is asked before it goes on. */
  const [asks, setAsks] = useState<"same" | "leave" | "word" | null>(null)
  const [isTouched, setIsTouched] = useState(false)
  const saveTemplate = useSaveTemplate()
  const isWide = useMediaQuery("(min-width: 1024px)")
  const isTouch = useMediaQuery("(pointer: coarse)")

  const { mutateAsync } = useSaveMemo()
  const autosave = useAutosave(save, () => {
    void queryClient.invalidateQueries({ queryKey: ["memos"] })
    if (isTemplate) void queryClient.invalidateQueries(memoTemplatesQuery)
  })
  const { stop, goOn } = autosave
  const editing = template?.editing
  useLayoutEffect(() => {
    if (!editing) return
    editing.current = { draftId: () => id.current, stop, goOn }
    return () => {
      editing.current = null
    }
  }, [editing, stop, goOn])
  /** What Word saved, if it couldn't be brought here. */
  const [notLoaded, setNotLoaded] = useState<{
    file: MemoFile
    error: Error
  } | null>(null)
  const files = useMemoFiles(({ word, pdf }) => {
    // Someone can read an attachment until the PDF is there.
    if (pdf) setChosenView("new")
    else setView("new")
    setWantsPdf(false)
    setNotLoaded(null)
    if (word && !sent.current.has(word)) inWord.forget()
    // Its PDF comes later, and by then the subject can be a different one.
    if (word && !pdf && !last && (!subject.trim() || subject === fromFile)) {
      const next = subjectFrom(word.about.name)
      setSubject(next)
      setFromFile(next)
    }
    setIsTouched(true)
    autosave.markChanged()
  })
  const { word, pdf: ownPdf } = files.files
  /** What Word saved that is on the page, or on its way there. */
  const taken = useRef(new Set([version?.word?.id]))
  function takeFromServer(file: MemoFile) {
    if (!id.current || taken.current.has(file.id)) return
    // Something newer was just chosen here.
    if (files.isReading() || (word && !sent.current.has(word))) return
    const query = memoFileQuery(id.current, file.id)
    taken.current.add(file.id)
    setNotLoaded(null)
    files.chooseWord({
      load: async () => {
        const { content } = await queryClient.fetchQuery(query)
        return new File([content], file.name, { type: file.type })
      },
      onRead: (ready) => sent.current.set(ready, file.id),
      onMissed: (error) => {
        // The next answer about Word brings it again, if there is one.
        taken.current.delete(file.id)
        if (error) setNotLoaded({ file, error })
      },
    })
  }
  const inWord = useWordEditing({
    memoId: savedId,
    isOn: files.isConvertible,
    prepare: async () => {
      await autosave.saveNow()
      return id.current!
    },
    onSaved: takeFromServer,
  })
  // Such as when Word saved it while this page was closed.
  const [isWithoutPages] = useState(
    files.isConvertible && !!version?.word && !version.pdf
  )
  const takeAtStart = useEffectEvent(() => {
    taken.current.delete(version!.word!.id)
    takeFromServer(version!.word!)
  })
  useEffect(() => {
    if (isWithoutPages) takeAtStart()
  }, [isWithoutPages])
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
      // Whoever writes a memo from a template signs it, not who made it.
      person: isTemplate ? "" : own.code,
      name: isTemplate ? "The writer" : own.fullName,
      role,
      box,
      isOwn: true,
      isGone: false,
    },
    ...approvers.map((one) => ({
      ...one,
      name:
        known.find(({ code }) => code === one.person)?.fullName ?? one.person,
      isOwn: false,
      isGone: !people.some(({ code }) => code === one.person),
    })),
  ]
  const firstOpen = signers.find(
    (one) => hasBoxes && !one.isGone && pages !== null && !isPlaced(one, pages)
  )
  const active = hasBoxes
    ? (signers.find(({ key }) => key === chosen) ?? firstOpen ?? null)
    : null
  const missing = missingIn({
    kind,
    hasWord: wordName !== null,
    // While it opens, it isn't missing.
    pages: pages ?? (hasPdf ? Infinity : null),
    subject,
    note: last ? note : null,
    signers,
    isTemplate,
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
  const lastSigners = useQuery({
    ...lastSignersQuery,
    enabled: !last && !isTemplate,
  })

  /** There is nothing to save as long as someone only looks at the page. */
  const isEmpty =
    !subject.trim() &&
    role === firstRole &&
    kind === "sign" &&
    approvers.length + copied.length + added.length === 0 &&
    !word &&
    !ownPdf

  async function save() {
    if (!id.current && isEmpty) return
    const isNew = (file: ReadyFile) => !sent.current.has(file)
    const draft: MemoDraft = {
      kind,
      subject: subject.trim(),
      note: note.trim() || null,
      role,
      box,
      approvers: signers.flatMap(({ isOwn, person, role, box }) =>
        isOwn ? [] : [{ person, role, box }]
      ),
      copied: copied.map(({ code }) => code),
    }
    // Someone can remove a file while it is still being sent.
    const dropped = [...sent.current].flatMap(([file, fileId]) =>
      attached.current.has(file) && !added.includes(file) ? [fileId] : []
    )
    await mutateAsync({
      id: id.current,
      isTemplate,
      draft,
      files: {
        word: word && isNew(word) ? word : null,
        pdf: ownPdf && isNew(ownPdf) ? ownPdf : null,
        pdfOf: word ? sent.current.get(word) : version?.word?.id,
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
      isFollowingWord: async () =>
        inWord.isOn && !!(await inWord.check())?.saved,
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
    setIsTouched(true)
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

  /** Nothing was saved for others yet, so it can go. */
  function leaveTemplate() {
    const isUnfinished = isTouched || template?.isResumed || !template?.id
    if (isUnfinished && (savedId || !isEmpty)) setAsks("leave")
    else void navigate("/settings/memos")
  }

  async function sendTemplate() {
    setIsGoing(true)
    try {
      await autosave.saveNow()
      // Nothing may save it again, because the draft goes with it.
      await autosave.stop()
      await saveTemplate.mutateAsync(id.current!)
      void navigate("/settings/memos")
    } catch {
      // The bar says why.
      autosave.goOn()
      setIsGoing(false)
    }
  }

  const startedFrom = isTemplate || last ? null : memo?.startedFrom
  /** Where the text comes from that nobody changed yet. */
  const sameText =
    startedFrom?.hasSameText && !word
      ? startedFrom.memo
        ? "the earlier memo"
        : "the template"
      : null

  async function publish(sure: { text?: boolean; word?: boolean } = {}) {
    if (missing.length > 0) {
      const [{ part }] = missing
      setIsChecked(true)
      if (part === "pages" || part === "files") setView("new")
      setOpened((all) => [...all, part])
      goToPart(part)
      return
    }
    if (files.isBusy || notLoaded) return goToPart("pages")
    if (inWord.isOpen && !sure.word) return setAsks("word")
    setIsGoing(true)
    try {
      // Word can have saved it a moment ago, or opened it again.
      const state =
        !inWord.isOn || !savedId
          ? null
          : sure.word
            ? await inWord.stop()
            : await inWord.check()
      if (state?.saved && !taken.current.has(state.saved.id)) {
        takeFromServer(state.saved)
        setAsks(null)
        setIsGoing(false)
        return goToPart("pages")
      }
      if (state?.isOpen) {
        setIsGoing(false)
        return setAsks("word")
      }
    } catch {
      setIsGoing(false)
      return
    }
    setAsks(null)
    if (isTemplate) return sendTemplate()
    if (sameText && !sure.text) {
      setIsGoing(false)
      return setAsks("same")
    }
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

  const isComplete =
    missing.length === 0 && !files.isBusy && !notLoaded && pages !== null
  const isReady = isComplete && !sameText && !inWord.isOpen
  const barWords = isNothing
    ? "There is nothing to save yet"
    : isReady
      ? isTemplate
        ? "Ready to save"
        : hasBoxes
          ? "Ready to sign and publish"
          : "Ready to publish"
      : isComplete && inWord.isOpen
        ? "Save and close it in Word first"
        : isComplete
          ? `The text is still ${sameText}'s`
          : wordName === null && isEmpty
            ? "Start with your Word file"
            : notLoaded
              ? "The file from Word didn't load"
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
    : !hasBoxes
      ? kind === "paper"
        ? "People sign on the printed page, so it needs room for the signatures"
        : "Nobody signs on the page"
      : active
        ? `${isTouch ? "Tap" : "Click"} the place where ${active.isOwn && !isTemplate ? "you sign" : isTemplate && active.isOwn ? "the writer signs" : `${active.name} signs`}`
        : isNewFile
          ? "Check that the signature boxes are still in the right place"
          : isTemplate || sameText
            ? null // Their own line stands there.
            : "Drag a box to move it, or its corner to change its size"

  const wordFile = word ? { id: "", ...word.about } : (version?.word ?? null)
  const currentWord = wordFile && {
    memoId: savedId,
    file: wordFile,
    content: word?.content,
  }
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
      {currentWord && inWord.isOn && (
        <WordNote
          hasBoxes={hasBoxes}
          word={inWord}
          current={currentWord}
          files={files}
        />
      )}
      {isTemplate && wordName && !inWord.step && !inWord.savedAt && (
        <PagesNote className="text-muted-foreground">
          Write words such as (month) or (amount) where the text changes each
          time.
        </PagesNote>
      )}
      {sameText && !inWord.step && (
        <PagesNote className={alertTones.amber}>
          {inWord.isOn
            ? `This is still the text of ${sameText}. Click Edit in Word to change it.`
            : `This is still the text of ${sameText}. To change it, open this draft on a computer, or replace the files.`}
        </PagesNote>
      )}
      {wantsPdf && pdfHelp}
      {!hasFilesCard && hasPdf && files.pdfProblem && (
        <FieldError>{files.pdfProblem}</FieldError>
      )}
      {notLoaded ? (
        <LoadProblem
          error={notLoaded.error}
          retry={() => takeFromServer(notLoaded.file)}
        />
      ) : pdf ? (
        <SignatureBoxes
          pdf={pdf}
          signers={hasBoxes ? signers : []}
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
  const kindHelp = (one: MemoKind) => {
    const { help, templateHelp = help } = memoKindWords[one]
    return isTemplate ? templateHelp : help
  }
  const kindPart = (
    <Part>
      <FormField id="kind" label="How it is approved" help={kindHelp(kind)}>
        <Select
          items={memoKinds.map((value) => ({
            value,
            label: memoKindWords[value].label,
          }))}
          value={kind}
          onValueChange={(next) => next && change(() => setKind(next))}
        >
          <SelectTrigger id="kind" className="w-full">
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {memoKinds.map((value) => (
              <SelectItem key={value} value={value}>
                <span className="flex flex-col gap-0.5 py-0.5 whitespace-normal">
                  <span>{memoKindWords[value].label}</span>
                  <span className="text-xs text-muted-foreground">
                    {kindHelp(value)}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    </Part>
  )
  const signersPart = (
    <Part part="signers">
      <h2 className="font-medium">{memoKindWords[kind].people}</h2>
      <MemoSignersField
        signers={signers}
        people={people}
        pages={pdf && hasBoxes ? pages : null}
        active={active?.key ?? null}
        placeWords={placeWords}
        problem={problemOf("signers")}
        isTemplate={isTemplate}
        onAdd={(person, role) => {
          change(() =>
            setApprovers((all) => [
              ...all,
              { key: crypto.randomUUID(), person, role, box: null },
            ])
          )
          if (!pdf || !hasBoxes) return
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
          approvers.length === 0 && !isTemplate && lastSigners.data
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
        help="Optional. They get the memo once it is approved."
      >
        <PeopleSelect
          id="copied"
          people={everyone.filter(
            ({ code, status }) =>
              status !== "left" && (isTemplate || code !== own.code)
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
      ["kind", "How it is approved", memoKindWords[kind].label, kindPart],
      [
        "signers",
        hasBoxes ? "Who signs" : "Who approves",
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

  // Only while there is nothing that it would replace.
  const fromMemo = isTemplate && !template.id && !wordName && isEmpty && (
    <Link
      to="/settings/memos/new/from-memo"
      className={cn(buttonVariants({ variant: "outline" }), "self-start")}
    >
      <CopyIcon />
      Use one of your memos
    </Link>
  )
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
          {inWord.isOn
            ? "Open it in Word and save it there. Or download it, and add the changed file here."
            : "Download it, change it in Word, then add it here. This device needs it as a PDF too."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {inWord.isOn && currentWord && (
          <EditInWord word={inWord} isMain={!isNewFile} />
        )}
        {!isNewFile && currentWord && <DownloadMemoFile {...currentWord} />}
        <WordPicker
          files={files}
          variant={isNewFile || inWord.isOn ? "outline" : "default"}
        >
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
  ) : (
    <Part part="files">
      <h2 className="font-medium">Files</h2>
      {!files.isConvertible && (
        <p className="text-muted-foreground">
          {wordName
            ? "To change the text, open this draft on a computer and use Edit in Word. Or replace both files here."
            : "A phone can't turn Word into a PDF, so add both here. On a computer the Word file is enough."}
        </p>
      )}
      {fromMemo}
      <div className="flex flex-col divide-y">
        <FileRow
          name={wordName ?? "Word file"}
          about={wordName ? "Word file" : ".docx, up to 10 MB"}
        >
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            {currentWord && <DownloadMemoFile {...currentWord} />}
            <WordPicker
              files={files}
              variant={wordName ? "outline" : "default"}
            >
              {wordName ? "Replace" : "Choose"}
            </WordPicker>
          </div>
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
        <WordDrop files={files} problem={filesProblem} isInCard>
          {fromMemo}
        </WordDrop>
      </PagesCard>
    ) : (
      <WordDrop files={files} problem={filesProblem}>
        {fromMemo}
      </WordDrop>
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
            <div className="flex flex-wrap gap-2">
              {inWord.isOn && currentWord ? (
                <WordButtons
                  word={inWord}
                  current={currentWord}
                  files={files}
                  isMain={sameText !== null}
                  onWrongPages={
                    hasPdf ? () => setWantsPdf(!wantsPdf) : undefined
                  }
                />
              ) : (
                <>
                  {currentWord && <DownloadMemoFile {...currentWord} />}
                  <WordPicker files={files} variant="outline">
                    Replace
                  </WordPicker>
                  {wrongPages}
                </>
              )}
            </div>
          </div>
        ) : (
          <h2 className="font-medium">Pages</h2>
        )
      }
      hint={hint}
      isHintStrong={pdf !== undefined && active !== null}
      problem={isWide ? problemOf("files") : null}
    >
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
  /** What someone changed now would go with the draft. */
  const isSending = isTemplate && isGoing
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
            : parentsFor(template)
        }
        page={
          last
            ? `Version ${version?.version}`
            : template
              ? template.id
                ? version?.subject || "Template"
                : "New template"
              : startedFrom || !memo
                ? "New memo"
                : "Draft memo"
        }
        title={last ? `Prepare version ${version?.version}` : undefined}
        about={
          memo && last
            ? `${last.version.subject} · ${memo.number}`
            : startedFrom?.memo
              ? `From your memo ${startedFrom.memo}`
              : startedFrom?.template
                ? `From the template ${startedFrom.template}`
                : undefined
        }
        actions={
          template
            ? template.id && (
                <DeleteTemplate id={template.id} stop={stop} goOn={goOn} />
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
      {template?.isResumed && (
        <Alert role="status" className={alertTones.amber}>
          <PencilLineIcon />
          <AlertTitle>You didn't save this template last time</AlertTitle>
          <AlertDescription>
            Go on where you stopped, or choose Cancel to start again.
          </AlertDescription>
        </Alert>
      )}
      {isWide ? (
        <div
          inert={isSending}
          className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-4"
        >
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
                {kindPart}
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
        <div inert={isSending} className="flex min-w-0 flex-col gap-4">
          {filesPart}
          {subjectPart}
          {kindPart}
          {signersPart}
          {pagesPart && pagesPlace}
          {attachmentsPart}
          {copiedPart}
        </div>
      )}
      <PrepareBar
        words={barWords}
        isReady={isReady}
        isSaving={autosave.isSaving}
        savedAt={autosave.savedAt}
        problem={memoProblem(autosave.error ?? saveTemplate.error)}
        isTemplate={isTemplate}
        publishLabel={hasBoxes ? "Sign and publish" : "Publish"}
        isGoing={isGoing}
        onSaveDraft={() => (isTemplate ? leaveTemplate() : void saveDraft())}
        onPublish={() => void publish()}
      />
      {isTemplate && (
        <LeaveTemplate
          isOpen={asks === "leave"}
          close={() => setAsks(null)}
          isNew={!template.id}
          draftId={() => id.current}
          stop={stop}
          goOn={goOn}
        />
      )}
      <AskDialog
        isOpen={asks === "word"}
        close={() => setAsks(null)}
        title="Save and close it in Word first?"
        yes={isTemplate ? "Save without it" : "Go on without it"}
        tone="violet"
        isPending={isGoing}
        onYes={() => void publish({ word: true })}
      >
        The document is still open in Word. What isn't saved there will be
        missing here, and Word can't save it afterwards.
      </AskDialog>
      <AskDialog
        isOpen={asks === "same"}
        close={() => setAsks(null)}
        title="Publish with the same text?"
        yes="Publish anyway"
        tone="violet"
        isPending={false}
        onYes={() => void publish({ text: true })}
      >
        The document is still exactly that of {sameText ?? "the template"}.
        Check that nothing in it has to change, such as a month or an amount.
      </AskDialog>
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
  const leave = useLeave()
  const [isAsking, setIsAsking] = useState(false)
  const { mutate, error, isPending, reset } = useDeleteMemo()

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
            mutate(id, {
              onSuccess: () => leave("/memos?list=mine"),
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
