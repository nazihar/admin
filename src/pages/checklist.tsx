import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"

import { PageHeader } from "@/components/page-header"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { CardColumns } from "@/components/card-columns"
import { EquipmentItems } from "@/components/equipment-items"
import { ListCard } from "@/components/list-card"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { StatusBadge } from "@/components/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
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
        checklist.equipment.length > 0 ? (
          <CardColumns>
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Equipment to give back</CardTitle>
              </CardHeader>
              <CardContent>
                <EquipmentItems equipment={checklist.equipment} canOpen />
              </CardContent>
            </Card>
            <Tasks checklist={checklist} />
          </CardColumns>
        ) : (
          <Tasks checklist={checklist} />
        )
      ) : (
        <Loading>
          <ListSkeleton title="Tasks" rows={5} />
        </Loading>
      )}
    </div>
  )
}

function Tasks({ checklist }: { checklist: Checklist }) {
  return (
    <ListCard
      title="Tasks"
      empty="No tasks."
      action={
        !checklist.isCancelled && (
          <Link
            to={`/checklists/${checklist.id}/tasks/new`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Add task
          </Link>
        )
      }
    >
      {checklist.tasks.map((task) => (
        <TaskItem
          key={task.id}
          checklistId={checklist.id}
          task={task}
          isCancelled={checklist.isCancelled}
        />
      ))}
    </ListCard>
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

function TaskItem({
  checklistId,
  task,
  isCancelled,
}: {
  checklistId: string
  task: ChecklistTask
  isCancelled: boolean
}) {
  const status = taskStatus(task, officeToday())

  return (
    <div role="listitem">
      <Item
        variant="outline"
        size="sm"
        render={<Link to={`/checklists/${checklistId}/tasks/${task.id}`} />}
      >
        <ItemContent className="min-w-0">
          <ItemTitle>{task.title}</ItemTitle>
          <ItemDescription>By {formatDate(task.dueOn)}</ItemDescription>
          <div className="text-sm text-muted-foreground">
            {task.assignee ? (
              <PersonName
                name={task.assignee.fullName}
                code={task.assignee.code}
              />
            ) : (
              "HR"
            )}
          </div>
        </ItemContent>
        {(status === "done" || !isCancelled) && (
          <ItemActions>
            <StatusBadge status={status} />
          </ItemActions>
        )}
      </Item>
    </div>
  )
}
