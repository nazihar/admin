import { useState } from "react"

import { prepareFile, type ReadyFile } from "@/lib/files"
import { memoFileProblem, type MemoFileProblem } from "@/lib/memo-files"
import { mostPages } from "@/lib/pdf"
import { mostAttached } from "../../shared/files"
import type { MemoFile } from "../../shared/memos"

const problemWords: Record<MemoFileProblem, string> = {
  type: "isn't a PDF, photo, Word or Excel file",
  size: "is larger than 10 MB",
  unreadable: "can't be opened",
  locked: "has a password. Save it without one",
  too_long: `has more than ${mostPages} pages`,
  not_converted: "can't be opened",
}

/** Checks files that someone chooses, and says what is wrong with the others. */
export function useChooseFiles({
  there,
  onAdd,
  tooMany,
  prepare = prepareFile,
  wrongType = problemWords.type,
}: {
  there: (MemoFile | ReadyFile)[]
  onAdd: (files: ReadyFile[]) => void
  /** What it says when there are more than fit. */
  tooMany: string
  /** Throws where a file is of no use. */
  prepare?: (file: File) => Promise<ReadyFile>
  wrongType?: string
}) {
  const [problem, setProblem] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function choose(chosen: File[]) {
    setIsBusy(true)
    const problems: string[] = []
    const ready: ReadyFile[] = []
    const known = new Set(
      there.flatMap((file) => ("about" in file ? file.about.fingerprint : []))
    )
    for (const file of chosen) {
      if (there.length + ready.length >= mostAttached) {
        problems.push(tooMany)
        break
      }
      try {
        const one = await prepare(file)
        if (known.has(one.about.fingerprint)) continue
        known.add(one.about.fingerprint)
        ready.push(one)
      } catch (error) {
        const why = memoFileProblem(error)
        const words = why === "type" ? wrongType : problemWords[why]
        problems.push(`${file.name} ${words}.`)
      }
    }
    setIsBusy(false)
    setProblem(problems.join(" ") || null)
    if (ready.length > 0) onAdd(ready)
  }

  return { choose: (files: File[]) => void choose(files), problem, isBusy }
}
