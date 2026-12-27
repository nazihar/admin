import { useRef, useState } from "react"
import { LoaderCircleIcon } from "lucide-react"

import { FormField } from "@/components/form-field"
import { Input } from "@/components/ui/input"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { canConvert, convertToPdf, type ConvertStep } from "@/lib/convert"
import type { ReadyFile } from "@/lib/files"
import {
  memoFileProblem,
  pdfNameFor,
  preparePdf,
  prepareWord,
  type MemoFileProblem,
} from "@/lib/memo-files"

const problemWords: Record<MemoFileProblem, string> = {
  type: "This isn't the right kind of file.",
  size: "This file is larger than 10 MB. Make its pictures smaller in Word.",
  unreadable: "This file can't be opened. Choose another one.",
  locked: "This PDF has a password. Save it without one, then choose it again.",
  too_long: "This is longer than 100 pages.",
  not_converted:
    "This file could not be turned into a PDF. Save it as a PDF in Word, and add that below.",
}

const stepWords = (now: ConvertStep) =>
  now.step === "download"
    ? "Getting the converter. This takes longer only the first time."
    : now.step === "start"
      ? "Starting the converter…"
      : "Turning your file into a PDF…"

export type ChosenFiles = { word: ReadyFile | null; pdf: ReadyFile | null }

/**
 * Chooses a Word file and turns it into a PDF here in the browser. Where that
 * doesn't work or doesn't look right, people add a PDF that Word made.
 */
export function MemoFileFields({
  files,
  setFiles,
  isRequired = true,
}: {
  files: ChosenFiles
  setFiles: (files: ChosenFiles) => void
  /** Not while the last files stay. */
  isRequired?: boolean
}) {
  const [now, setNow] = useState<ConvertStep | null>(null)
  const [wordProblem, setWordProblem] = useState<MemoFileProblem | null>(null)
  const [pdfProblem, setPdfProblem] = useState<MemoFileProblem | null>(null)
  const [isConvertible] = useState(canConvert)
  // Turning a file into a PDF takes longer than choosing the next one.
  const latest = useRef(0)

  async function chooseWord(chosen: File | undefined) {
    const turn = ++latest.current
    const isLatest = () => turn === latest.current
    setWordProblem(null)
    setPdfProblem(null)
    setNow(null)
    setFiles({ word: null, pdf: null })
    if (!chosen) return

    let word: ReadyFile
    try {
      word = await prepareWord(chosen)
    } catch (error) {
      if (isLatest()) setWordProblem(memoFileProblem(error))
      return
    }
    if (!isLatest()) return
    setFiles({ word, pdf: null })
    if (!isConvertible) return

    try {
      const made = await convertToPdf(word.content, (step) => {
        if (isLatest()) setNow(step)
      })
      const pdf = await preparePdf(new File([made], pdfNameFor(chosen.name)))
      if (isLatest()) setFiles({ word, pdf })
    } catch (error) {
      if (!isLatest()) return
      const problem = memoFileProblem(error)
      setWordProblem(problem === "unreadable" ? "not_converted" : problem)
    } finally {
      if (isLatest()) setNow(null)
    }
  }

  async function choosePdf(chosen: File | undefined) {
    if (!chosen) return
    const turn = ++latest.current
    setNow(null)
    setPdfProblem(null)
    try {
      const pdf = await preparePdf(chosen)
      if (turn !== latest.current) return
      setWordProblem(null)
      setFiles({ ...files, pdf })
    } catch (error) {
      if (turn === latest.current) setPdfProblem(memoFileProblem(error))
    }
  }

  return (
    <>
      <FormField
        id="word"
        label="Word file"
        help={
          isConvertible
            ? "A .docx file, up to 10 MB. It becomes a PDF here on your computer."
            : "A .docx file, up to 10 MB."
        }
        problem={
          wordProblem === "type"
            ? "Choose a .docx file. In Word, use Save as for an older .doc file."
            : wordProblem && problemWords[wordProblem]
        }
      >
        <Input
          id="word"
          type="file"
          accept=".docx"
          required={isRequired}
          onChange={(event) => void chooseWord(event.target.files?.[0])}
        />
      </FormField>
      {now && (
        <div role="status">
          <Progress value={now.step === "download" ? now.share * 100 : null}>
            <ProgressLabel className="flex items-center gap-2 font-normal text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" />
              {stepWords(now)}
            </ProgressLabel>
          </Progress>
        </div>
      )}
      {files.word && !now && (
        <FormField
          id="pdf"
          label={isConvertible ? "PDF from Word, if needed" : "PDF from Word"}
          help={
            isConvertible
              ? "Only if the pages don't look right: in Word, use Save as, then PDF, and choose that file here."
              : "This device can't turn the file into a PDF. In Word, use Save as, then PDF, and choose that file here. Or use a computer."
          }
          problem={
            pdfProblem === "type"
              ? "Choose a PDF file."
              : pdfProblem && problemWords[pdfProblem]
          }
        >
          <Input
            // Another Word file needs another PDF.
            key={files.word.about.fingerprint}
            id="pdf"
            type="file"
            accept=".pdf"
            required={!files.pdf}
            onChange={(event) => void choosePdf(event.target.files?.[0])}
          />
        </FormField>
      )}
    </>
  )
}
