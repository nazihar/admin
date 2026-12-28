import { useEffect, useState } from "react"

import { openPdf, type OpenPdf, type PdfPage } from "@/lib/pdf"

type State = { pdf?: OpenPdf; error?: Error }
export type PageSize = Pick<PdfPage, "width" | "height">

/** Opens a PDF for as long as it is on the screen. */
export function usePdf(
  file: Blob | undefined
): State & { sizesBefore?: PageSize[] } {
  const [state, setState] = useState<State & { file?: Blob }>({})

  useEffect(() => {
    if (!file) return
    let isWanted = true
    let opened: OpenPdf | undefined
    openPdf(file)
      .then((pdf) => {
        opened = pdf
        if (isWanted) setState({ file, pdf })
        else pdf.close()
      })
      .catch((error: Error) => {
        if (isWanted) setState({ file, error })
      })
    return () => {
      isWanted = false
      opened?.close()
    }
  }, [file])

  // What was open before is closed already. The next one takes its place.
  return state.file === file ? state : { sizesBefore: state.pdf?.pages }
}
