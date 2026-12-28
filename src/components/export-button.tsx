import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Saves a list as an Excel file. It looks the same on every page. */
export function ExportButton({
  save,
  disabled = false,
}: {
  save: () => Promise<void>
  /** Such as while the list loads, or when it is empty. */
  disabled?: boolean
}) {
  const { mutate, error, isPending } = useMutation({ mutationFn: save })

  return (
    <>
      <Button
        variant="outline"
        disabled={disabled || isPending}
        onClick={() => mutate()}
      >
        <DownloadIcon />
        Export
      </Button>
      {error && (
        <p
          role="alert"
          className="order-last basis-full text-sm text-destructive"
        >
          The file wasn&rsquo;t made. Reload the page, then try again.
        </p>
      )}
    </>
  )
}
