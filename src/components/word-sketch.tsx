import {
  CheckIcon,
  DownloadIcon,
  EllipsisIcon,
  FilePenLineIcon,
  LoaderCircleIcon,
  UploadIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { alertTones } from "@/lib/status"
import { cn } from "@/lib/utils"

// SKETCH ONLY: how Edit in Word would look. Nothing here works.
export type Sketch =
  "filled" | "again" | "open" | "saved" | "help" | "tnew" | "tready" | "tchange"

export const barFor: Record<Sketch, string> = {
  filled: "The text is still the template's",
  again: "The text is still the earlier memo's",
  open: "Save and close it in Word first",
  saved: "Ready to sign and publish",
  help: "Save and close it in Word first",
  tnew: "Start with your Word file",
  tready: "Ready to save",
  tchange: "Still missing: someone else for Gita Mockup",
}

export function WordButtons({ state }: { state: Sketch }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant={["filled", "again"].includes(state) ? "default" : "outline"}
      >
        <FilePenLineIcon />
        {state === "open" || state === "help" ? "Open again" : "Edit in Word"}
      </Button>
      <Button type="button" variant="outline" size="icon" aria-label="More">
        <EllipsisIcon />
      </Button>
    </div>
  )
}

export function WordNote({ state }: { state: Sketch }) {
  const box = "flex items-center gap-2 rounded-lg border px-3 py-2"
  if (state === "filled" || state === "again") {
    return (
      <p className={cn(box, alertTones.amber)}>
        This is still the text of{" "}
        {state === "again" ? "the earlier memo" : "the template"}. Click Edit in
        Word to change it.
      </p>
    )
  }
  if (state.startsWith("t")) {
    return (
      <p className={cn(box, "text-muted-foreground")}>
        Write words such as (month) or (amount) where the text changes each
        time.
      </p>
    )
  }
  if (state === "saved") {
    return (
      <p className={cn(box, alertTones.green)}>
        <CheckIcon className="size-4 shrink-0" />
        Saved from Word at 8:41 PM. Check the signature boxes below.
      </p>
    )
  }
  return (
    <>
      <div className={cn(box, alertTones.blue)}>
        <LoaderCircleIcon className="size-4 shrink-0" />
        <span className="flex-1">
          Open in Word. Press Save there, and the pages here change by
          themselves.
        </span>
        {state === "open" && (
          <button
            type="button"
            className="shrink-0 underline underline-offset-4"
          >
            Not working?
          </button>
        )}
      </div>
      {state === "help" && (
        <div className="flex flex-col gap-3 rounded-lg border border-dashed p-3">
          <p className="font-medium">Word didn't open, or can't save?</p>
          <ol className="list-decimal pl-5 text-muted-foreground">
            <li>Download the Word file.</li>
            <li>Change it in Word or a similar program, and save it.</li>
            <li>Add the changed file here. Everything else stays as it is.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline">
              <DownloadIcon />
              Download
            </Button>
            <Button type="button">
              <UploadIcon />
              Add changed file
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
