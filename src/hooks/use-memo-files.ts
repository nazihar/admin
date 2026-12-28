import { useLayoutEffect, useRef, useState } from "react"

import { canConvert } from "@/lib/can-convert"
import { convertToPdf, type ConvertStep } from "@/lib/convert"
import { useDownloadShare } from "@/lib/converter-files"
import type { ReadyFile } from "@/lib/files"
import {
  memoFileProblem,
  pdfNameFor,
  preparePdf,
  prepareWord,
  type MemoFileProblem,
  type ReadyPdf,
} from "@/lib/memo-files"

const problemWords: Record<MemoFileProblem, string> = {
  type: "This isn't the right kind of file.",
  size: "This file is larger than 10 MB. Make its pictures smaller in Word.",
  unreadable: "This file can't be opened. Choose another one.",
  locked: "This PDF has a password. Save it without one, then choose it again.",
  too_long: "This is longer than 100 pages.",
  not_converted:
    "This file could not be turned into a PDF. Save it as a PDF in Word, and add that too.",
}

const wordProblemWords = {
  ...problemWords,
  type: "Choose a .docx file. In Word, use Save as for an older .doc file.",
}

type ChosenFiles = { word: ReadyFile | null; pdf: ReadyPdf | null }

/** A Word file that the server has already. */
type FileFromServer = {
  load: () => Promise<File>
  onRead: (word: ReadyFile) => void
  /** It didn't get here. Without an error, something newer came first. */
  onMissed: (error: Error | null) => void
}

/**
 * The Word file that someone chose, and its PDF, which is made here in the
 * browser. Where that doesn't work or doesn't look right, people add a PDF
 * that Word made. Empty until they choose something.
 */
export function useMemoFiles(onChange: (files: ChosenFiles) => void) {
  const [files, setFiles] = useState<ChosenFiles>({ word: null, pdf: null })
  const [step, setStep] = useState<ConvertStep | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const share = useDownloadShare()
  const [wordProblem, setWordProblem] = useState<MemoFileProblem | null>(null)
  const [pdfProblem, setPdfProblem] = useState<MemoFileProblem | null>(null)
  const [isConvertible] = useState(canConvert)
  // Turning a file into a PDF takes longer than choosing the next one.
  const latest = useRef(0)
  /** While a file that someone chose here is on its way to the page. */
  const isReading = useRef(false)
  // Meanwhile people fill in the rest, which this has to know about.
  const report = useRef(onChange)
  useLayoutEffect(() => {
    report.current = onChange
  })

  function change(next: ChosenFiles) {
    setFiles(next)
    report.current(next)
  }

  async function chooseWord(source: File | FileFromServer) {
    const isFile = source instanceof File
    isReading.current = isFile
    const turn = ++latest.current
    const isLatest = () => turn === latest.current
    setWordProblem(null)
    setPdfProblem(null)
    setStep(null)
    setIsBusy(true)
    let chosen: File
    try {
      chosen = isFile ? source : await source.load()
      if (!isLatest()) return isFile ? undefined : source.onMissed(null)
    } catch (error) {
      if (isLatest()) setIsBusy(false)
      if (!isFile) source.onMissed(isLatest() ? (error as Error) : null)
      return
    }
    try {
      const word = await prepareWord(chosen)
      if (!isLatest()) return isFile ? undefined : source.onMissed(null)
      isReading.current = false
      if (!isFile) source.onRead(word)
      change({ word, pdf: null })
      if (!isConvertible) return
      const made = await convertToPdf(word.content, (next) => {
        if (isLatest()) setStep(next)
      })
      const pdf = await preparePdf(new File([made], pdfNameFor(chosen.name)))
      if (isLatest()) change({ word, pdf })
    } catch (error) {
      if (!isLatest()) return
      const problem = memoFileProblem(error)
      // Only a file that was read can fail later on.
      const isRead = !["type", "size"].includes(problem)
      setWordProblem(isRead ? "not_converted" : problem)
    } finally {
      if (isLatest()) {
        isReading.current = false
        setStep(null)
        setIsBusy(false)
      }
    }
  }

  async function choosePdf(chosen: File) {
    const turn = ++latest.current
    isReading.current = false
    setStep(null)
    setPdfProblem(null)
    setIsBusy(true)
    try {
      const pdf = await preparePdf(chosen)
      if (turn !== latest.current) return
      setWordProblem(null)
      change({ ...files, pdf })
    } catch (error) {
      if (turn === latest.current) setPdfProblem(memoFileProblem(error))
    } finally {
      if (turn === latest.current) setIsBusy(false)
    }
  }

  return {
    files,
    chooseWord: (file: File | FileFromServer) => void chooseWord(file),
    isReading: () => isReading.current,
    choosePdf: (file: File) => void choosePdf(file),
    /** While a file that was just chosen isn't ready yet. */
    isBusy,
    /** What the converter does. It also downloads before anyone needs it. */
    step: step ?? (share === null ? null : ("download" as const)),
    share,
    isConvertible,
    wordProblem: wordProblem && wordProblemWords[wordProblem],
    pdfProblem:
      pdfProblem === "type"
        ? "Choose a PDF file."
        : pdfProblem && problemWords[pdfProblem],
  }
}

export type MemoFiles = ReturnType<typeof useMemoFiles>
