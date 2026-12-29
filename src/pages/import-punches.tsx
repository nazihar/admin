import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { DateInput } from "@/components/date-input"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { FormField } from "@/components/form-field"
import { FormSection } from "@/components/form-section"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { RowCard } from "@/components/row-card"
import { PageHeader } from "@/components/page-header"
import { TableSection } from "@/components/table-section"
import { WaitingButton } from "@/components/waiting-button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  attendanceSettingsQuery,
  importPunches,
  unknownNumbersQuery,
} from "@/lib/api"
import { formatCount, formatDate } from "@/lib/format"
import { addDays } from "../../shared/leave-days"
import { readPunches } from "../../shared/punch-file"
import type { UnknownNumbers } from "../../shared/punches"
import { officeToday } from "../../shared/today"

export function ImportPunchesPage() {
  const settings = useQuery(attendanceSettingsQuery)
  const unknown = useQuery(unknownNumbersQuery)
  const error = settings.error ?? unknown.error

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        parents={[{ to: "/attendance/team", label: "Attendance" }]}
        page="Import"
        title="Import punches"
      />
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([settings.refetch(), unknown.refetch()])}
        />
      ) : settings.data && unknown.data ? (
        <>
          <DeviceFile startsOn={settings.data.startsOn} />
          <Unknown numbers={unknown.data.numbers} />
        </>
      ) : (
        <Loading>
          <FormSkeleton fields={2} />
        </Loading>
      )}
    </div>
  )
}

/** The start of last month, or of attendance if that is later. */
function usualFirstDay(startsOn: string) {
  const lastMonth = addDays(`${officeToday().slice(0, 7)}-01`, -1)
  const first = `${lastMonth.slice(0, 7)}-01`
  return first > startsOn ? first : startsOn
}

type File = ReturnType<typeof readPunches>

function DeviceFile({ startsOn }: { startsOn: string }) {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [from, setFrom] = useState(() => usualFirstDay(startsOn))
  const [problem, setProblem] = useState<string | null>(null)
  const [sent, setSent] = useState<number | null>(null)
  const [added, setAdded] = useState<number | null>(null)

  const punches = file?.punches.filter(([, at]) => at >= from) ?? []
  const isBusy = sent !== null

  async function choose(chosen: globalThis.File | undefined) {
    setProblem(null)
    setAdded(null)
    setFile(null)
    if (!chosen) return
    const content = readPunches(await chosen.text(), officeToday())
    if (content.punches.length > 0) setFile(content)
    else setProblem("There are no punches in this file.")
  }

  async function save() {
    setProblem(null)
    setSent(0)
    try {
      setAdded(await importPunches(punches, setSent))
      setFile(null)
    } catch {
      // Parts that were saved are skipped the next time.
      setProblem("Not finished. Choose Import again to carry on.")
    } finally {
      setSent(null)
      await queryClient.invalidateQueries()
    }
  }

  return (
    <>
      <FormSection title="Device file">
        <FormField
          id="file"
          label="File from the attendance device"
          help="The text file that the device saves on a USB stick, often named attlog.dat."
          problem={problem}
        >
          <Input
            id="file"
            type="file"
            accept=".dat,.txt,.csv"
            disabled={isBusy}
            onClick={(event) => (event.currentTarget.value = "")}
            onChange={(event) => void choose(event.target.files?.[0])}
          />
        </FormField>
        <FormField
          id="from"
          label="Leave out punches before"
          help="Importing the same days again changes nothing."
        >
          <DateInput
            id="from"
            value={from}
            disabled={isBusy}
            onChange={(event) => setFrom(event.target.value)}
          />
        </FormField>
      </FormSection>

      {file && (
        <Card role="group" aria-label="Result">
          <CardHeader className="border-b">
            <CardTitle>Check and import</CardTitle>
            <CardDescription role="status">
              {isBusy
                ? `Sent ${formatCount(sent, "punch", "punches")} of ${punches.length}`
                : `${formatCount(punches.length, "punch", "punches")} from ${formatCount(new Set(punches.map(([number]) => number)).size, "number", "numbers")}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <Days punches={punches.map(([, at]) => at.slice(0, 10))} />
            {file.unreadable > 0 && (
              <p>
                {formatCount(file.unreadable, "line", "lines")} left out,
                because they are unreadable or in the future.
              </p>
            )}
          </CardContent>
          <CardFooter className="justify-end">
            <WaitingButton
              waiting="Importing…"
              isWaiting={isBusy}
              disabled={punches.length === 0}
              onClick={() => void save()}
            >
              Import {formatCount(punches.length, "punch", "punches")}
            </WaitingButton>
          </CardFooter>
        </Card>
      )}
      {added !== null && (
        <p role="status" className="text-sm">
          Imported. {formatCount(added, "punch is", "punches are")} new.
        </p>
      )}
    </>
  )
}

function Days({ punches }: { punches: string[] }) {
  if (punches.length === 0) return <p>There are no punches from this day on.</p>
  // Not Math.max or a spread, because a file can be very long.
  const first = punches.reduce((one, other) => (other < one ? other : one))
  const last = punches.reduce((one, other) => (other > one ? other : one))
  return (
    <p>
      From {formatDate(first)} to {formatDate(last)}
    </p>
  )
}

type UnknownNumber = UnknownNumbers["numbers"][number]

const pathOf = ({ deviceNumber }: UnknownNumber) =>
  `/attendance/team/import/numbers/${deviceNumber}`

const numberColumns: Column<UnknownNumber>[] = [
  {
    title: "Device number",
    isLink: true,
    cell: ({ deviceNumber }) => `Number ${deviceNumber}`,
  },
  { title: "Last punch", cell: ({ lastOn }) => formatDate(lastOn) },
  { title: "Punches", isNumber: true, cell: ({ punches }) => punches },
]

function Unknown({ numbers }: Pick<UnknownNumbers, "numbers">) {
  return (
    <TableSection
      title="Numbers without a person"
      empty="Every number in the punches belongs to someone"
      columns={numberColumns}
      rows={numbers}
      keyOf={({ deviceNumber }) => String(deviceNumber)}
      linkTo={pathOf}
      card={(number) => (
        <RowCard
          to={pathOf(number)}
          title={`Number ${number.deviceNumber}`}
          description={`${formatCount(number.punches, "punch", "punches")}, last on ${formatDate(number.lastOn)}`}
        />
      )}
    />
  )
}
