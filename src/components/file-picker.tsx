import { useRef, type ComponentProps, type RefObject } from "react"

import { Button } from "@/components/ui/button"

type Choosing = {
  /** What to choose, for screen readers. */
  label: string
  accept: string
  multiple?: boolean
  onChoose: (files: File[]) => void
}

/** Out of sight. Something else clicks it, such as an entry of a menu. */
export const FileInput = ({
  ref,
  label,
  onChoose,
  ...props
}: Choosing & { ref: RefObject<HTMLInputElement | null> }) => (
  <input
    ref={ref}
    type="file"
    aria-label={label}
    tabIndex={-1}
    className="sr-only"
    onChange={(event) => {
      const chosen = [...(event.target.files ?? [])]
      // The same file can be chosen again, such as after a change in Word.
      event.target.value = ""
      if (chosen.length > 0) onChoose(chosen)
    }}
    {...props}
  />
)

/** A button that opens the device's own window to choose files. */
export function FilePicker({
  label,
  accept,
  multiple = false,
  onChoose,
  ...props
}: Omit<ComponentProps<typeof Button>, "type" | "onClick"> & Choosing) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button type="button" onClick={() => input.current?.click()} {...props} />
      <FileInput ref={input} {...{ label, accept, multiple, onChoose }} />
    </>
  )
}
