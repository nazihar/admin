import { DownloadIcon, ExternalLinkIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { useObjectUrl } from "@/hooks/use-object-url"
import type { ReadFile } from "@/lib/files"
import { cn } from "@/lib/utils"
import { isPicture } from "../../shared/files"

/** A picture, or for other files the ways to open them. */
export function OpenedFile({
  file: { name, type, content },
}: {
  file: ReadFile
}) {
  const address = useObjectUrl(content)
  if (!address) return null

  return (
    <>
      {isPicture(type) && (
        <img
          src={address}
          alt={name}
          className="max-h-[60svh] rounded-lg border object-contain"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {/* A browser shows these by itself, and only saves the others. */}
        {(isPicture(type) || type === "application/pdf") && (
          <a
            href={address}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            <ExternalLinkIcon />
            Open in a new tab
          </a>
        )}
        <a
          href={address}
          download={name}
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          <DownloadIcon />
          Download
        </a>
      </div>
    </>
  )
}
