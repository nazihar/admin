import type { PersonLink } from "./employees"
import type { AttachedFile } from "./files"
import type { UserName } from "./users"

export const memoStatuses = [
  /** Never published. Only its initiator knows it. */
  "draft",
  "waiting",
  "returned",
  "taken_back",
  /** Everyone approved it, and now it is signed on paper. */
  "paper",
  "approved",
  "cancelled",
] as const
export type MemoStatus = (typeof memoStatuses)[number]

export const memoKinds = [
  /** Everyone puts their signature on the pages. */
  "sign",
  /** Everyone only presses a button. */
  "approve",
  /** The same, and after that everyone signs the printed memo. */
  "paper",
] as const
export type MemoKind = (typeof memoKinds)[number]

/** While its initiator prepares the first or the next version. */
export const isInPreparation = (status: MemoStatus) =>
  status === "draft" || status === "returned" || status === "taken_back"

export const longestSubject = 200
export const longestRole = 60
export const longestNote = 1000
export const longestPlace = 100
export const longestMemoComment = 2000
export const mostApprovers = 15
export const mostCopied = 50
export const mostMarks = 500
export const mostRects = 200
export const mostPoints = 2000

/** The usual words above a signature. People can write others. */
export const memoRoles = [
  "Prepared by",
  "Checked by",
  "Reviewed by",
  "Recommended by",
  "Approved by",
]

/** In shares of the page's width and height, so 0 to 1. */
export type Spot = { x: number; y: number }
export type Area = Spot & { width: number; height: number }
export type MemoBox = Area & { page: number }

/** Where a new box starts out, in shares of a page. The date is in it too. */
export const boxSize = { width: 0.22, height: 0.07 }
export const smallestBox = { width: 0.08, height: 0.03 }

export type MemoSummary = {
  id: string
  /** Such as NZ/MEMO/2026/0001. Empty until it is published. */
  number: string | null
  subject: string
  status: MemoStatus
  /** Of what is published, or signed until then. */
  kind: MemoKind
  version: number
  initiator: PersonLink
  /** Whose answer comes next. */
  waitsFor: PersonLink | null
  /** When it was last published, or changed before that. */
  at: string
  isMine: boolean
  /** It is this person's turn to sign, approve or return it. */
  isMyTurn: boolean
  isApprover: boolean
  /** Its initiator has to choose someone else for the next answer. */
  needsOther: boolean
  /** Something happened that this person hasn't seen. */
  hasNews: boolean
}

export type MemoStepStatus =
  /** Others come first, or nobody signs this version anymore. */
  "later" | "waiting" | "signed" | "returned"

export type MemoStep = {
  id: string
  /** 0 is the initiator. */
  position: number
  person: PersonLink
  role: string
  box: MemoBox | null
  status: MemoStepStatus
  answeredAt: string | null
  /** Why they returned it. Empty if their comments say it. */
  reason: string | null
  /** For the one who comes next: on leave until this day. */
  awayUntil: string | null
  /** They left, or can't sign in anymore. */
  isGone: boolean
}

export type MemoFile = Pick<AttachedFile, "id" | "name" | "type" | "size">

export type MemoOutcome = "returned" | "taken_back" | "approved" | "cancelled"

export type SignedPaper = {
  /** A scan, or a photo of each page. */
  files: MemoFile[]
  /** Where the paper itself is kept. */
  place: string | null
  by: UserName
  at: string
}

export type MemoVersion = {
  id: string
  version: number
  subject: string
  /** What the initiator wrote about it. */
  note: string | null
  /** Empty while it is being prepared. */
  publishedAt: string | null
  outcome: MemoOutcome | null
  kind: MemoKind
  /** What people signed on paper. */
  paper: SignedPaper | null
  /** Only for the initiator. */
  word: MemoFile | null
  pdf: MemoFile | null
  attachments: MemoFile[]
  steps: MemoStep[]
}

export const memoEventKinds = [
  "published",
  "opened",
  "signed",
  "approved",
  "returned",
  "taken_back",
  "cancelled",
  "paper_added",
  "paper_changed",
  "replaced",
  "handed_over",
] as const
export type MemoEventKind = (typeof memoEventKinds)[number]

export type MemoEvent = {
  id: number
  kind: MemoEventKind
  at: string
  by: UserName
  version: number
  message: string | null
  /** For "replaced": who was asked before, and who is asked now. */
  from: PersonLink | null
  to: PersonLink | null
}

export type MemoDetails = MemoSummary & {
  /** The newest first. */
  versions: MemoVersion[]
  copied: PersonLink[]
  /** Oldest first. */
  events: MemoEvent[]
  /** Change the version in preparation, and publish it. */
  canPrepare: boolean
  canTakeBack: boolean
  canCancel: boolean
  /** Choose someone else for a signature that is still open. */
  canReplace: boolean
  canChangeCopied: boolean
  /** Add what people signed on paper, or change it later. */
  canAddPaper: boolean
  /** See the marks of others. */
  canReview: boolean
  /** Add marks and answer them. */
  canMark: boolean
  /** The server's clock when it answered, to say what was seen. */
  readAt: string
  /** An admin prepares a template in it. */
  isTemplate: boolean
  /** For a draft that was filled in from another memo or a template. */
  startedFrom: StartedFrom | null
}

/** What desktop Word does with the file of a draft. */
export type WordState = {
  /** When Word last fetched it, maybe only to show it. */
  readAt: string | null
  /** When Word last closed it, after it could change it. */
  closedAt: string | null
  /** Word has it open, and can change it. */
  isOpen: boolean
  /** When Word last saved it. */
  savedAt: string | null
  /** What Word saved, unless someone added another file since. */
  saved: MemoFile | null
}

export type StartedFrom = {
  /** The subject of the template, unless it was deleted since. */
  template: string | null
  /** The number of the earlier memo. */
  memo: string | null
  /** Nobody changed the Word file yet. */
  hasSameText: boolean
}

export type MemoTemplateSummary = {
  id: string
  subject: string
  approvers: (PersonLink & { isGone: boolean })[]
  changedAt: string
}

export type MemoTemplates = {
  all: MemoTemplateSummary[]
  canChange: boolean
  /** A new template that this admin has started, but not saved yet. */
  ownDraft: string | null
}

/** What a new memo is filled in from. */
export type MemoStart = { from: "template" | "memo"; id: string }

/** Someone who can be asked to sign. */
export type MemoPerson = PersonLink & { awayUntil: string | null }

/** Who signed the last memo that someone published, to ask them again. */
export type LastSigners = {
  /** The initiator's own. */
  role: string
  approvers: { person: string; role: string }[]
}

/** What the initiator fills in, besides the files. */
export type MemoDraft = {
  kind: MemoKind
  /** Can wait until it is published. */
  subject: string
  note: string | null
  /** The initiator's own. */
  role: string
  box: MemoBox | null
  approvers: { person: string; role: string; box: MemoBox | null }[]
  /** Employee IDs of the people who get it once it is approved. */
  copied: string[]
}

export type MemoMarkShape =
  | { kind: "highlight"; areas: Area[] }
  | { kind: "comment"; spot: Spot }
  /** Lines as someone drew them. */
  | { kind: "pen"; lines: Spot[][] }
export type MemoMarkKind = MemoMarkShape["kind"]

export type NewMemoMark = {
  version: string
  page: number
  shape: MemoMarkShape
  text: string | null
  isShared: boolean
}

export type MemoReply = { id: number; by: UserName; at: string; text: string }

export type MemoMark = {
  id: string
  /** The number on the page. Only marks that others see have one. */
  number: number | null
  version: number
  page: number
  shape: MemoMarkShape
  text: string | null
  by: UserName
  at: string
  isMine: boolean
  isShared: boolean
  /**
   * Whoever made it can still change or delete it. What others see stays once
   * someone replied, marked it as done, or got the memo back with it.
   */
  canChange: boolean
  resolved: { by: UserName; at: string } | null
  replies: MemoReply[]
}

export const memoNumber = (year: number, count: number) =>
  `NZ/MEMO/${year}/${String(count).padStart(4, "0")}`

/** Someone's signature: a PNG that you can see through. */
export const largestSignature = 200 * 1024
export type OwnSignature = { image: string; savedAt: string }

/** How much of a signature's box the date under it takes. */
export const dateShare = 0.24
