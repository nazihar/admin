import { useRef, useState } from "react"

import { FormField } from "@/components/form-field"
import { Input } from "@/components/ui/input"
import { useObjectUrl } from "@/hooks/use-object-url"
import {
  acceptedFiles,
  BadFile,
  formatFileSize,
  prepareFile,
  type FileProblem,
  type ReadyFile,
} from "@/lib/files"
import { isPicture } from "../../shared/files"

const problemWords: Record<FileProblem, string> = {
  type: "Choose a PDF, photo, Word or Excel file.",
  size: "This file is larger than 10 MB. For a PDF, scan it at a lower quality.",
  unreadable: "This file can't be opened. Choose another one.",
}

/** Chooses one file, and shows a picture as it will be saved. */
export function FileField({
  file,
  setFile,
}: {
  file: ReadyFile | null
  setFile: (file: ReadyFile | null) => void
}) {
  const [problem, setProblem] = useState<FileProblem | null>(null)
  const isShown = file !== null && isPicture(file.about.type)
  const picture = useObjectUrl(isShown ? file.content : undefined)

  const latest = useRef(0)

  async function choose(chosen: File | undefined) {
    // A large photo can take longer than the file that is chosen after it.
    const turn = ++latest.current
    setProblem(null)
    setFile(null)
    if (!chosen) return
    try {
      const ready = await prepareFile(chosen)
      if (turn === latest.current) setFile(ready)
    } catch (error) {
      if (turn !== latest.current) return
      setProblem(error instanceof BadFile ? error.problem : "unreadable")
    }
  }

  return (
    <>
      <FormField
        id="file"
        label="File"
        help="PDF, photo, Word or Excel, up to 10 MB. Photos are made smaller."
        problem={problem && problemWords[problem]}
      >
        <Input
          id="file"
          type="file"
          accept={acceptedFiles}
          required
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </FormField>
      {file && (
        <div className="flex flex-col gap-2 text-xs text-muted-foreground">
          {picture && (
            <img
              src={picture}
              alt="The photo as it will be saved"
              className="max-h-80 rounded-lg border object-contain"
            />
          )}
          <p>
            {isShown && "Check that everything is readable. "}
            {formatFileSize(file.about.size)}
          </p>
        </div>
      )}
    </>
  )
}
