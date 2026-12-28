import { useState } from "react"
import {
  CircleCheckIcon,
  ClockIcon,
  DatabaseBackupIcon,
  FileSignatureIcon,
  GaugeIcon,
  InboxIcon,
  ScanFaceIcon,
  SquareCheckBigIcon,
  UserIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"
import { Link } from "react-router"

import {
  AnswerButtons,
  AnswerDialogs,
  AnswerProblems,
} from "@/components/answer-requests"
import { Lines, SmallLink } from "@/components/home-parts"
import { PersonAvatar } from "@/components/person"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useAnswers, type Answers } from "@/hooks/use-answers"
import { shownUrgent } from "@/lib/home-lists"
import { badgeTones } from "@/lib/status"
import type { UrgentRow } from "@/lib/urgent"

const icons: Record<UrgentRow["kind"], LucideIcon> = {
  request: InboxIcon,
  task: SquareCheckBigIcon,
  memo: FileSignatureIcon,
  office: WrenchIcon,
  record: UserIcon,
  punch: ClockIcon,
  device: ScanFaceIcon,
  backup: DatabaseBackupIcon,
  limit: GaugeIcon,
}

/**
 * What can't wait, with the answer to a request in the row itself. A single
 * line when there is nothing.
 */
export function UrgentCard({
  rows,
  empty,
}: {
  rows: UrgentRow[]
  empty: string
}) {
  const [isAll, setIsAll] = useState(false)
  const shown = isAll ? rows : rows.slice(0, shownUrgent)
  const hidden = rows.length - shown.length
  const answers = useAnswers(
    shown.flatMap(({ request }) => (request ? [request] : []))
  )

  return (
    <Card role="group" aria-label="Urgent" className="gap-0 py-0">
      {rows.length > 0 && (
        <CardHeader className="border-b pt-4">
          <CardTitle className="flex items-center gap-2">
            Urgent
            <Badge className={badgeTones.red}>{rows.length}</Badge>
          </CardTitle>
        </CardHeader>
      )}
      {/* The request may be gone from the list, such as when it was answered. */}
      <div className="px-4 pt-3 empty:hidden">
        <AnswerProblems answers={answers} />
      </div>
      {rows.length === 0 ? (
        <CardContent className="flex items-center gap-3 py-4">
          <CircleCheckIcon className="size-5 shrink-0 text-green-700 dark:text-green-400" />
          {empty}
        </CardContent>
      ) : (
        <CardContent className="px-0">
          <Lines>
            {shown.map((row) => (
              <UrgentItem key={row.id} row={row} answers={answers} />
            ))}
          </Lines>
          {hidden > 0 && (
            <div className="border-t px-4 py-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAll(true)}
              >
                Show {hidden} more
              </Button>
            </div>
          )}
        </CardContent>
      )}
      <AnswerDialogs answers={answers} />
    </Card>
  )
}

function UrgentItem({ row, answers }: { row: UrgentRow; answers: Answers }) {
  const { kind, title, about, why, tone, to, person, request, action } = row
  const Icon = icons[kind]

  return (
    <Item className="relative rounded-none border-0 px-4 has-[a:hover]:bg-muted">
      <ItemMedia>
        {person ? (
          <PersonAvatar name={person.fullName} code={person.code} />
        ) : (
          <span className="flex size-8 items-center justify-center rounded-full bg-muted">
            <Icon className="size-4" />
          </span>
        )}
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-none flex flex-wrap gap-x-2 gap-y-1.5">
          <Link to={to} className="after:absolute after:inset-0">
            {title}
          </Link>
          <Badge className={badgeTones[tone]}>{why}</Badge>
        </ItemTitle>
        <ItemDescription className="line-clamp-none">{about}</ItemDescription>
      </ItemContent>
      {(request ?? action) && (
        <ItemActions className="relative z-10 w-full justify-end sm:w-auto">
          {request && <AnswerButtons answers={answers} request={request} />}
          {action && <SmallLink to={action.to}>{action.label}</SmallLink>}
        </ItemActions>
      )}
    </Item>
  )
}
