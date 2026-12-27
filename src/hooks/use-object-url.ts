import { useEffect, useState } from "react"

/** An address for something in memory, for as long as it is on the screen. */
export function useObjectUrl(content: Blob | undefined): string | undefined {
  const [address, setAddress] = useState<string>()
  useEffect(() => {
    if (!content) return
    const next = URL.createObjectURL(content)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- it has to be given back
    setAddress(next)
    return () => {
      URL.revokeObjectURL(next)
      setAddress(undefined)
    }
  }, [content])
  return address
}
