import { useEffect, useState } from "react"

type Status = "checking" | "running" | "unavailable"

const statusText: Record<Status, string> = {
  checking: "Checking the server…",
  running: "Server is running",
  unavailable: "The server can't be reached",
}

export function App() {
  const [status, setStatus] = useState<Status>("checking")

  useEffect(() => {
    const controller = new AbortController()

    fetch("/api/health", { signal: controller.signal })
      .then((response) => setStatus(response.ok ? "running" : "unavailable"))
      .catch(() => {
        if (!controller.signal.aborted) setStatus("unavailable")
      })

    return () => controller.abort()
  }, [])

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-1 p-4 text-sm">
      <h1 className="text-lg font-medium">Admin</h1>
      <p role="status" className="text-muted-foreground">
        {statusText[status]}
      </p>
    </main>
  )
}

export default App
