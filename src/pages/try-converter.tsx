import { useState } from "react"
import { DownloadIcon } from "lucide-react"

import { FormSection } from "@/components/form-section"
import { MemoFileFields, type ChosenFiles } from "@/components/memo-file-fields"
import { PageHeader } from "@/components/page-header"
import { PdfPages } from "@/components/pdf-pages"
import { buttonVariants } from "@/components/ui/button"
import { useObjectUrl } from "@/hooks/use-object-url"
import { usePdf } from "@/hooks/use-pdf"
import { cn } from "@/lib/utils"

/** Shows how a Word file looks as a PDF. Nothing is sent or saved. */
export function TryConverterPage() {
  const [files, setFiles] = useState<ChosenFiles>({ word: null, pdf: null })
  const { pdf } = usePdf(files.pdf?.content)
  const address = useObjectUrl(files.pdf?.content)

  return (
    <>
      <PageHeader
        page="Try the converter"
        about="Compare the pages with Word. Nothing is sent or saved."
        actions={
          files.pdf &&
          address && (
            <a
              href={address}
              download={files.pdf.about.name}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <DownloadIcon />
              Download the PDF
            </a>
          )
        }
      />
      <FormSection title="File">
        <div className="flex flex-col gap-4 sm:col-span-2">
          <MemoFileFields files={files} setFiles={setFiles} />
        </div>
      </FormSection>
      {pdf && <PdfPages pdf={pdf} hasText className="w-full max-w-3xl" />}
    </>
  )
}
