import { useRef, type ComponentProps } from "react"

import { Button } from "@/components/ui/button"

/** A button that opens the device's own window to choose files. */
export function FilePicker({
  label,
  accept,
  multiple = false,
  onChoose,
  ...props
}: Omit<ComponentProps<typeof Button>, "type" | "onClick"> & {
  /** What to choose, for screen readers. */
  label: string
  accept: string
  multiple?: boolean
  onChoose: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button type="button" onClick={() => input.current?.click()} {...props} />
      <input
        ref={input}
        type="file"
        aria-label={label}
        tabIndex={-1}
        className="sr-only"
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])]
          // The same file can be chosen again, such as after a change in Word.
          event.target.value = ""
          if (chosen.length > 0) onChoose(chosen)
        }}
      />
    </>
  )
}
