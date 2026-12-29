import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"

/** What every import from Excel does: check a file, show it, then save it. */
export function useFileImport<Checked>({
  check,
  doneTo,
}: {
  /** What is in the file, or words about why it can't be used. */
  check: (file: File) => Promise<Checked | string>
  /** Where people see what they imported. */
  doneTo: string
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [checked, setChecked] = useState<Checked | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function run(work: () => Promise<void>) {
    setIsBusy(true)
    setProblem(null)
    try {
      await work()
    } catch {
      setProblem("That didn't work. Check your connection, then try again.")
    } finally {
      setIsBusy(false)
    }
  }

  return {
    checked,
    /** For `ImportSteps`. */
    steps: {
      problem,
      isBusy,
      onChoose: (file: File | undefined) =>
        void run(async () => {
          setChecked(null)
          if (!file) return
          const answer = await check(file)
          if (typeof answer === "string") setProblem(answer)
          else setChecked(answer)
        }),
    },
    download: (work: () => Promise<void>) => void run(work),
    /**
     * Saves it. It answers with new problems when someone else changed
     * something a moment ago, and with null when everything is saved.
     */
    save: (work: () => Promise<Checked | null>) =>
      void run(async () => {
        const again = await work()
        if (again) {
          setChecked(again)
          return
        }
        await queryClient.invalidateQueries()
        void navigate(doneTo)
      }),
  }
}
