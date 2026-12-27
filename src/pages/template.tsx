import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PencilIcon, PlayIcon, Trash2Icon } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router"

import { AskDialog } from "@/components/ask-dialog"
import type { Column } from "@/components/data-table"
import { LinkedText } from "@/components/linked-text"
import { LoadProblem } from "@/components/load-problem"
import { PageHeader } from "@/components/page-header"
import { PersonName } from "@/components/person"
import { RowCard } from "@/components/row-card"
import { TableSection } from "@/components/table-section"
import { PriorityBadge } from "@/components/task-parts"
import { Button, buttonVariants } from "@/components/ui/button"
import { meQuery } from "@/lib/api"
import { formatCount } from "@/lib/format"
import { templateQuery, useRemoveTemplate } from "@/lib/template-api"
import { describeDays, doerLabels } from "@/lib/template-words"
import type { ProjectKind } from "../../shared/projects"
import {
  mostTemplateTasks,
  type TemplateDetails,
  type TemplateTask,
} from "../../shared/templates"

const parents = [
  { to: "/projects", label: "Projects" },
  { to: "/projects/templates", label: "Templates" },
]

/** The tasks that a project gets when it starts from this template. */
export function TemplatePage() {
  const { templateId = "" } = useParams()
  const { data: template, error, refetch } = useQuery(templateQuery(templateId))

  return (
    <>
      <PageHeader
        parents={parents}
        page={template?.name ?? "Template"}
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
    </>
  )
}

function Buttons({ template }: { template: TemplateDetails }) {
  const { id, canChange, canRemove, tasks } = template
  const navigate = useNavigate()
  // Whoever starts a project owns it, which takes an employee record.
  const { data: me } = useQuery(meQuery)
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
      {canChange && (
        <Link
          to={`/projects/templates/${id}/edit`}
          className={buttonVariants({ variant: "outline" })}
        >
          <PencilIcon />
          Edit
        </Link>
      )}
      {me?.employee && tasks.length > 0 && (
        <Link to={`/projects/start/${id}`} className={buttonVariants()}>
          <PlayIcon />
          Start project
        </Link>
      )}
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
            onSuccess: () => navigate("/projects/templates", { replace: true }),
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
  const { id, tasks, canChange } = template ?? {}
  const kind = template?.kind ?? null
  // Whoever only uses it has nothing to open.
  const pathOf = (task: TemplateTask) =>
    canChange ? `/projects/templates/${id}/tasks/${task.id}` : null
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
      cell: ({ priority }) =>
        priority === "normal" ? (
          "Normal"
        ) : (
          <PriorityBadge priority={priority} />
        ),
    },
  ]

  return (
    <TableSection
      title="Tasks"
      empty="No tasks yet"
      action={
        canChange &&
        (tasks?.length ?? 0) < mostTemplateTasks && (
          <Link
            to={`/projects/templates/${id}/tasks/new`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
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
          badge={<PriorityBadge priority={task.priority} />}
        />
      )}
    />
  )
}
