import { BadFile, prepareFile, type ReadyFile } from "@/lib/files"
import { BadPdf, openPdf } from "@/lib/pdf"
import { typeOfName } from "../../shared/files"

/** A memo's Word file and the PDF that everyone reads and signs. */
export type MemoFiles = { word: ReadyFile; pdf: ReadyFile }

export type MemoFileProblem =
  "type" | "size" | "unreadable" | "locked" | "too_long" | "not_converted"

export async function prepareWord(file: File): Promise<ReadyFile> {
  if (!typeOfName(file.name)?.includes("wordprocessingml")) {
    throw new BadFile("type")
  }
  return prepareFile(file)
}

/** Also opens it, so a file that nobody can read is never sent. */
export async function preparePdf(file: File): Promise<ReadyFile> {
  if (typeOfName(file.name) !== "application/pdf") throw new BadFile("type")
  const ready = await prepareFile(file)
  const { close } = await openPdf(ready.content)
  close()
  return ready
}

export const pdfNameFor = (name: string) =>
  `${name.replace(/\.[^.]*$/, "")}.pdf`

export const memoFileProblem = (error: unknown): MemoFileProblem =>
  error instanceof BadFile || error instanceof BadPdf
    ? error.problem
    : "unreadable"
