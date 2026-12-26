import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { PageHeader } from "@/components/page-header"
import { Loading } from "@/components/skeletons"
import type { Column } from "@/components/data-table"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { checklistQuery, useChangeChecklist } from "@/lib/api"
import {
  checklistKindLabels,
  checklistStatus,
  taskStatus,
} from "@/lib/checklist-words"
import { formatDate } from "@/lib/format"
import { buttonTones, statuses } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { Checklist, ChecklistTask } from "../../shared/checklists"
import type { HeldEquipment } from "../../shared/equipment"
import { officeToday } from "../../shared/today"

const parents = [{ to: "/checklists", label: "Checklists" }]

export function ChecklistPage() {
  const { id = "" } = useParams()
  const { data: checklist, error, refetch } = useQuery(checklistQuery(id))

  return (
    <div className="flex flex-col gap-4">
      {checklist && !error ? (
        <ChecklistHeader checklist={checklist} />
      ) : (
        <PageHeader parents={parents} page="Checklist" isLoading={!error} />
      )}
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : checklist ? (
        <>
          {checklist.equipment.length > 0 && (
            <EquipmentToReturn equipment={checklist.equipment} />
          )}
          <Tasks checklist={checklist} />
        </>
      ) : (
        <Loading>
          <Tasks checklist={undefined} />
        </Loading>
      )}
    </div>
  )
}

const equipmentColumns: Column<HeldEquipment>[] = [
  { title: "Name", isLink: true, cell: ({ name }) => name },
  { title: "Type", from: "medium", cell: ({ type }) => type },
  { title: "Sticker number", cell: ({ tag }) => tag },
  { title: "Has it since", cell: ({ givenOn }) => formatDate(givenOn) },
]

function EquipmentToReturn({ equipment }: { equipment: HeldEquipment[] }) {
  return (
    <TableSection
      title="Equipment to give back"
      empty=""
      columns={equipmentColumns}
      rows={equipment}
      keyOf={({ id }) => id}
      linkTo={({ id }) => `/equipment/${id}`}
      card={({ id, name, type, tag, givenOn }) => (
        <RowCard
          to={`/equipment/${id}`}
          title={name}
          description={
            <>
              {[type, tag].filter(Boolean).join(", ")}
              <br />
              Since {formatDate(givenOn)}
            </>
          }
        />
      )}
    />
  )
}

const Doer = ({ task: { assignee } }: { task: ChecklistTask }) =>
  assignee ? <PersonName name={assignee.fullName} code={assignee.code} /> : "HR"

function Tasks({ checklist }: { checklist: Checklist | undefined }) {
  const { id, isCancelled, tasks } = checklist ?? {}
  const pathOf = (task: ChecklistTask) => `/checklists/${id}/tasks/${task.id}`
  const badgeOf = (task: ChecklistTask) => {
    const status = taskStatus(task, officeToday())
    return (
      (status === "done" || !isCancelled) && <StatusBadge status={status} />
    )
  }

  return (
    <TableSection
      title="Tasks"
      empty="No tasks"
      action={
        checklist &&
        !isCancelled && (
          <Link
            to={`/checklists/${id}/tasks/new`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Add task
          </Link>
        )
      }
      columns={[
        {
          title: "Task",
          isLink: true,
          isLong: true,
          cell: ({ title }) => title,
        },
        {
          title: "Who does it",
          from: "medium",
          cell: (task) => <Doer task={task} />,
        },
        { title: "Do it by", cell: ({ dueOn }) => formatDate(dueOn) },
        { title: "Status", cell: badgeOf },
      ]}
      rows={tasks}
      keyOf={(task) => task.id}
      linkTo={pathOf}
      card={(task) => (
        <RowCard
          to={pathOf(task)}
          title={task.title}
          description={
            <>
              By {formatDate(task.dueOn)}
              <br />
              <Doer task={task} />
            </>
          }
          badge={badgeOf(task)}
        />
      )}
    />
  )
}

function ChecklistHeader({ checklist }: { checklist: Checklist }) {
  const { id, employee, kind, date, done, total, isCancelled } = checklist
  const { mutate, error, isPending } = useChangeChecklist(id)
  const [isCancelling, setIsCancelling] = useState(false)

  return (
    <>
      <PageHeader
        parents={parents}
        page={employee.fullName}
        person={{
          name: employee.fullName,
          code: employee.code,
          to: `/employees/${employee.code}`,
        }}
        badge={<StatusBadge status={checklistStatus(checklist)} />}
        about={
          <>
            <p>
              {checklistKindLabels[kind]}, {formatDate(date)}
            </p>
            <p>
              {done} of {total} tasks done
            </p>
          </>
        }
        actions={
          !isCancelled && (
            <>
              <Button variant="outline" onClick={() => setIsCancelling(true)}>
                Cancel checklist
              </Button>
              <Link
                to={`/checklists/${id}/date`}
                className={cn(buttonVariants({ variant: "outline" }))}
              >
                Change date
              </Link>
            </>
          )
        }
      />
      <Dialog open={isCancelling} onOpenChange={setIsCancelling}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this checklist?</DialogTitle>
            <DialogDescription>
              Nobody sees its tasks as something to do anymore. It stays in the
              list of finished checklists.
            </DialogDescription>
          </DialogHeader>
          <p role="alert" className="text-sm text-destructive">
            {error && "Not saved. Reload the page, then try again."}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCancelling(false)}>
              Keep it
            </Button>
            <Button
              className={buttonTones[statuses.cancelled.tone]}
              disabled={isPending}
              onClick={() =>
                mutate(
                  { type: "cancel" },
                  { onSuccess: () => setIsCancelling(false) }
                )
              }
            >
              Cancel checklist
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
