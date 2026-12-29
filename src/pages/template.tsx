import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import type { Column } from "@/components/data-table"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { SettingsHeader } from "@/components/settings-header"
import { StatusBadge } from "@/components/status-badge"
import { TableSection } from "@/components/table-section"
import { Button, buttonVariants } from "@/components/ui/button"
import { formatCount } from "@/lib/format"
import { templateQuery, useRemoveTemplate } from "@/lib/template-api"
import { describeDays, doerLabels } from "@/lib/template-words"
import { cn } from "@/lib/utils"
import type { ProjectKind } from "../../shared/projects"
import {
  mostTemplateTasks,
  type TemplateDetails,
  type TemplateTask,
} from "../../shared/templates"

/** The tasks that a project gets when it starts from this template. */
export function TemplatePage() {
  const { templateId = "" } = useParams()
  const { data: template, error, refetch } = useQuery(templateQuery(templateId))

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        parent="templates"
        page={template?.name ?? "Template"}
        kind="Template"
        about={
          template?.description && <LinkedText text={template.description} />
        }
        actions={template && <Buttons template={template} />}
        isLoading={!template && !error}
      />
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : (
        <Tasks template={template} />
      )}
    </div>
  )
}

function Buttons({ template }: { template: TemplateDetails }) {
  const { id, canRemove } = template
  const navigate = useNavigate()
  const { mutate, error, isPending, reset } = useRemoveTemplate(id)
  const [isRemoving, setIsRemoving] = useState(false)

  return (
    <>
      {canRemove && (
        <Button variant="outline" onClick={() => setIsRemoving(true)}>
          <Trash2Icon />
          Remove
        </Button>
      )}
      <Link
        to={`/settings/templates/${id}/edit`}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        <PencilIcon />
        Edit
      </Link>
      <AskDialog
        isOpen={isRemoving}
        close={() => {
          setIsRemoving(false)
          reset()
        }}
        title="Remove this template?"
        yes="Remove template"
        problem={error && "Not removed. Reload the page, then try again."}
        isPending={isPending}
        onYes={() =>
          mutate(undefined, {
            onSuccess: () => navigate("/settings/templates", { replace: true }),
          })
        }
      >
        Nobody can start a project from it anymore. Projects that were started
        from it stay as they are.
      </AskDialog>
    </>
  )
}

function Doer({
  task,
  kind,
}: {
  task: TemplateTask
  kind: ProjectKind | null
}) {
  return task.person ? (
    <PersonName name={task.person.fullName} code={task.person.code} />
  ) : (
    doerLabels(kind)[task.doer]
  )
}

const stepWords = ({ steps }: TemplateTask) =>
  steps.length > 0 && formatCount(steps.length, "step", "steps")

function Tasks({ template }: { template: TemplateDetails | undefined }) {
  const { id, tasks } = template ?? {}
  const kind = template?.kind ?? null
  const pathOf = (task: TemplateTask) =>
    `/settings/templates/${id}/tasks/${task.id}`
  const columns: Column<TemplateTask>[] = [
    {
      title: "Task",
      isLink: true,
      isLong: true,
      cell: (task) => (
        <>
          {task.title}
          {task.steps.length > 0 && (
            <span className="block font-normal text-muted-foreground">
              {stepWords(task)}
            </span>
          )}
        </>
      ),
    },
    {
      title: "When",
      from: "medium",
      cell: ({ days }) => describeDays(days, kind),
    },
    { title: "Who does it", cell: (task) => <Doer task={task} kind={kind} /> },
    {
      title: "Priority",
      from: "medium",
      cell: ({ priority }) => <StatusBadge status={priority} />,
    },
  ]

  return (
    <TableSection
      title="Tasks"
      empty="No tasks yet"
      action={
        tasks &&
        tasks.length < mostTemplateTasks && (
          <Link
            to={`/settings/templates/${id}/tasks/new`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            <PlusIcon />
            Add task
          </Link>
        )
      }
      columns={columns}
      rows={tasks}
      keyOf={(task) => task.id}
      linkTo={pathOf}
      card={(task) => (
        <RowCard
          to={pathOf(task)}
          title={task.title}
          description={
            <>
              {[describeDays(task.days, kind), stepWords(task)]
                .filter(Boolean)
                .join(", ")}
              <br />
              <Doer task={task} kind={kind} />
            </>
          }
          badge={<StatusBadge status={task.priority} />}
        />
      )}
    />
  )
}
