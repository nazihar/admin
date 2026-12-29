import { PageTabs } from "@/components/page-tabs"
import { HolidayBar, Holidays } from "@/components/holidays"
import { EmptyState } from "@/components/empty-state"
import { LeaveBalances, LeaveHistory } from "@/components/leave-balances"
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { useKept } from "@/hooks/use-kept"

const labels = {
  balances: "Balances",
  history: "History",
  holidays: "Holidays",
}
type TabName = keyof typeof labels

/** A person's leave. Their own page also has the holidays of the office. */
export function LeaveTabs({
  code,
  isOwn = false,
}: {
  /** Null for a login without an employee record. */
  code: string | null
  isOwn?: boolean
}) {
  const names = (Object.keys(labels) as TabName[]).filter(
    (name) => isOwn || name !== "holidays"
  )
  const [tab, setTab] = useKept(
    (address) => names.find((name) => name === address.get("tab")) ?? names[0],
    (name) => ({ tab: name === names[0] ? null : name })
  )
  // Without one it is the year with the next holiday.
  const [year, setYear] = useKept<number | null>(
    (address) => Number(/^20\d\d$/.exec(address.get("year") ?? "")) || null,
    (year) => ({ year: year === null ? null : String(year) })
  )

  return (
    <Tabs value={tab} onValueChange={setTab} className="gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTabs>
          {names.map((name) => (
            <TabsTrigger key={name} value={name}>
              {labels[name]}
            </TabsTrigger>
          ))}
        </PageTabs>
        {tab === "holidays" && <HolidayBar chosen={year} onChoose={setYear} />}
      </div>
      <TabsContent value={tab} className="flex flex-col gap-4">
        {tab === "holidays" ? (
          <Holidays chosen={year} />
        ) : code === null ? (
          <EmptyState
            title="No leave"
            help="This login has no employee record, so it has no leave."
          />
        ) : tab === "history" ? (
          <LeaveHistory code={code} />
        ) : (
          <LeaveBalances code={code} />
        )}
      </TabsContent>
    </Tabs>
  )
}
