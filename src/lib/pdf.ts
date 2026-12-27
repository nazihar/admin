import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist"
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url"

import { pdfVersion } from "../../shared/converter"

const folder = `/pdf/${pdfVersion}/`

export type PdfPage = {
  page: PDFPageProxy
  /** In points, as someone sees it, so also when the page is turned. */
  width: number
  height: number
}

export type OpenPdf = {
  pages: PdfPage[]
  /** Gives the memory back. */
  close: () => void
}

export type PdfProblem = "locked" | "unreadable" | "too_long"
export class BadPdf extends Error {
  readonly problem: PdfProblem
  constructor(problem: PdfProblem) {
    super(problem)
    this.name = "BadPdf"
    this.problem = problem
  }
}

/** A memo is a letter, not a book. */
export const mostPages = 100

/** The program for PDF files is only loaded once someone needs it. */
export async function loadPdfProgram() {
  const program = await import("pdfjs-dist")
  program.GlobalWorkerOptions.workerSrc = pdfWorker
  return program
}

/** Opens a PDF to show its pages. */
export async function openPdf(file: Blob): Promise<OpenPdf> {
  const { getDocument } = await loadPdfProgram()
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: `${folder}cmaps/`,
    standardFontDataUrl: `${folder}standard_fonts/`,
    wasmUrl: `${folder}wasm/`,
    // The rules for our pages don't allow it. It has a slower way too.
    useWasm: false,
  })
  let document: PDFDocumentProxy
  try {
    document = await task.promise
  } catch (error) {
    void task.destroy()
    const isLocked = (error as Error).name === "PasswordException"
    throw new BadPdf(isLocked ? "locked" : "unreadable")
  }
  try {
    if (document.numPages > mostPages) throw new BadPdf("too_long")
    const pages = await Promise.all(
      Array.from({ length: document.numPages }, async (_, index) => {
        const page = await document.getPage(index + 1)
        const { width, height } = page.getViewport({ scale: 1 })
        return { page, width, height }
      })
    )
    return { pages, close: () => void task.destroy() }
  } catch (error) {
    void task.destroy()
    throw error instanceof BadPdf ? error : new BadPdf("unreadable")
  }
}
