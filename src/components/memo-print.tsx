import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { PrinterIcon } from "lucide-react"

import { LoadProblem } from "@/components/load-problem"
import { OpenedFile } from "@/components/opened-file"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { memoFileQuery, memoSignaturesQuery } from "@/lib/memo-api"
import {
  printMemo,
  printName,
  isReadyForPaper,
  warningFor,
} from "@/lib/memo-print"
import { pathToMemo } from "@/lib/memo-words"
import type { MemoDetails, MemoVersion } from "../../shared/memos"

/** The version on the screen as a PDF, with the signatures in it. */
export function MemoPrint({
  label,
  ...props
}: {
  memo: MemoDetails
  version: MemoVersion
  /** On the button. Without it, there is only a picture. */
  label?: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  if (!props.version.pdf) return null

  return (
    <>
      <Button
        variant="outline"
        size={label ? "default" : "icon"}
        aria-label={label ?? "Print or download"}
        onClick={() => setIsOpen(true)}
      >
        <PrinterIcon />
        {label}
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent>
          <Printed {...props} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function aboutPrint(version: MemoVersion) {
  const warning = warningFor(version)
  if (warning) return `Every page says "${warning}".`
  if (isReadyForPaper(version)) {
    return "To sign on paper. Every page has the number and version, so the scan can be matched later."
  }
  return {
    sign: "With all signatures, and a last page that lists who signed.",
    approve: "With a last page that lists who approved it, and when.",
    paper:
      "Without the signatures. They are on the signed paper, beside the memo.",
  }[version.kind]
}

function Printed({
  memo,
  version,
}: {
  memo: MemoDetails
  version: MemoVersion
}) {
  const queryClient = useQueryClient()
  const signed = version.steps.filter(({ status }) => status === "signed")
  const name = printName(memo, version)
  const { data, error, refetch } = useQuery({
    queryKey: ["memo-print", version.id, version.outcome, signed.length],
    queryFn: async () => {
      const [file, signatures] = await Promise.all([
        queryClient.fetchQuery(memoFileQuery(memo.id, version.pdf!.id)),
        queryClient.fetchQuery(
          memoSignaturesQuery(memo.id, version.id, signed.length)
        ),
      ])
      return printMemo({
        memo,
        version,
        pdf: file.content,
        signatures,
        link: window.location.origin + pathToMemo(memo.id),
      })
    },
    // Made again each time, because it takes memory and little else.
    gcTime: 0,
    staleTime: "static",
    retry: false,
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 break-all">{name}</DialogTitle>
        <DialogDescription>{aboutPrint(version)}</DialogDescription>
      </DialogHeader>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <OpenedFile file={{ name, type: "application/pdf", content: data }} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Making the PDF…
        </p>
      )}
    </>
  )
}
