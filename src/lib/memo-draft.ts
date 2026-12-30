import { longestSubject, type MemoBox, type MemoKind } from "../../shared/memos"

/** Someone who signs, as the page shows them while the memo is prepared. */
export type Signer = {
  /** Stays the same while the order changes. */
  key: string
  /** Their employee ID. */
  person: string
  name: string
  designation: string | null
  box: MemoBox | null
  isOwn: boolean
  /** They left, or can't sign in anymore. */
  isGone: boolean
}

/** A place on a page that the PDF doesn't have anymore doesn't count. */
export const isPlaced = ({ box }: Pick<Signer, "box">, pages: number) =>
  box !== null && box.page <= pages

/** The parts of the page, to go to what is missing. */
export type DraftPart = "files" | "subject" | "note" | "signers" | "pages"
export type Missing = { part: DraftPart; words: string }

/** What a memo still needs before it can be published, in the page's order. */
export function missingIn({
  kind = "sign",
  hasWord,
  pages,
  subject,
  note,
  signers,
  isTemplate = false,
}: {
  /** Only signatures in the app need a place on the pages. */
  kind?: MemoKind
  hasWord: boolean
  /** How many the PDF has, or null without one. */
  pages: number | null
  subject: string
  /** Only for a later version. */
  note: string | null
  signers: Signer[]
  /** Then someone else signs first, whoever writes the memo. */
  isTemplate?: boolean
}): Missing[] {
  const missing: Missing[] = []
  if (!hasWord) missing.push({ part: "files", words: "the Word file" })
  else if (pages === null) missing.push({ part: "files", words: "the PDF" })
  if (!subject.trim()) missing.push({ part: "subject", words: "the subject" })
  if (note !== null && !note.trim()) {
    missing.push({ part: "note", words: "what changed" })
  }
  for (const { isGone, name } of signers) {
    if (isGone) {
      missing.push({ part: "signers", words: `someone else for ${name}` })
    }
  }
  if (pages !== null && kind === "sign") {
    const open = signers.filter((one) => !one.isGone && !isPlaced(one, pages))
    for (const { isOwn, name } of open) {
      missing.push({
        part: "pages",
        words: !isOwn
          ? `a place for ${name}`
          : isTemplate
            ? "a place for the writer"
            : "your place on the page",
      })
    }
  }
  if (signers.every(({ isOwn }) => isOwn)) {
    missing.push({ part: "signers", words: "an approver" })
  }
  return missing
}

/** Such as "the subject, what changed and an approver". */
export const listWords = (words: string[]) =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`

/** People name their files after what they are about. */
export const subjectFrom = (fileName: string) =>
  fileName
    .replace(/\.[^.]*$/, "")
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, longestSubject)
