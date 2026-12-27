import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { useParams } from "react-router"

import { CheckField } from "@/components/check-field"
import { Form } from "@/components/form"
import { FormField } from "@/components/form-field"
import { FormFooter } from "@/components/form-footer"
import { FormSection } from "@/components/form-section"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PeopleSelect } from "@/components/people-select"
import { SearchSelect } from "@/components/search-select"
import { FormSkeleton, Loading } from "@/components/skeletons"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { employeesQuery, fieldProblem, Refused } from "@/lib/api"
import { mainDayLabel } from "@/lib/template-words"
import { projectQuery, useChangeProject } from "@/lib/project-api"
import { readText } from "@/lib/record-form"
import type { PersonLink } from "../../shared/employees"
import {
  longestProjectName,
  mostMembers,
  type ProjectDetails,
} from "../../shared/projects"
import { longestText } from "../../shared/tasks"

/** Everyone who works here now. */
export function usePeople() {
  const { data, ...query } = useQuery(employeesQuery)
  return { ...query, people: data?.filter(({ status }) => status !== "left") }
}

export function EditProjectPage() {
  const { projectId = "" } = useParams()
  const { people, ...everyone } = usePeople()
  const project = useQuery(projectQuery(projectId))
  const change = useChangeProject(projectId)
  // Whoever gives it to someone else can't change it anymore after that.
  const isSaving = change.isPending || change.isSuccess
  const error =
    everyone.error ??
    project.error ??
    (project.data && !project.data.isOwner && !isSaving
      ? new Refused({ error: "not_allowed" })
      : null)

  return (
    <Modal title="Edit project" parent={`/projects/${projectId}`}>
      {error ? (
        <LoadProblem
          error={error}
          retry={() => Promise.all([everyone.refetch(), project.refetch()])}
        />
      ) : people && project.data ? (
        <EditProjectForm
          people={people}
          project={project.data}
          change={change}
        />
      ) : (
        <Loading>
          <FormSkeleton fields={5} />
        </Loading>
      )}
    </Modal>
  )
}

function EditProjectForm({
  people,
  project,
  change: { mutate, error, isPending, reset },
}: {
  people: PersonLink[]
  project: ProjectDetails
  change: ReturnType<typeof useChangeProject>
}) {
  const leave = useLeave()
  const backTo = `/projects/${project.id}`
  // The people and date of one for joining or leaving have rules of their own.
  const hasOwnRules = project.kind !== null
  const [members, setMembers] = useState(project.members)
  const [isOpen, setIsOpen] = useState(project.isOpen)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const words = {
      name: readText(form, "name"),
      description: readText(form, "description").trim() || null,
    }
    const changes = hasOwnRules
      ? words
      : {
          ...words,
          owner: people.find(({ code }) => code === readText(form, "owner"))
            ?.code,
          members: members.map(({ code }) => code),
          isOpen,
          endsOn: readText(form, "endsOn") || null,
        }
    mutate({ type: "edit", changes }, { onSuccess: () => leave(backTo) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Edit project">
        <FormField
          id="name"
          label="Name"
          problem={fieldProblem(error, "name", "Enter a name.")}
        >
          <Input
            id="name"
            name="name"
            placeholder="Such as: move to the new office"
            defaultValue={project.name}
            maxLength={longestProjectName}
            autoComplete="off"
            required
          />
        </FormField>
        <DescriptionField description={project.description} />
        {!hasOwnRules && (
          <>
            <FormField
              id="owner"
              label="Owner"
              help="They decide about the project, its members and its tasks."
              problem={fieldProblem(
                error,
                "owner",
                "Choose someone who works here now."
              )}
            >
              <SearchSelect
                id="owner"
                placeholder="Search employees"
                people
                options={people.map(({ code, fullName }) => ({
                  value: code,
                  label: fullName,
                  detail: code,
                }))}
                defaultValue={project.owner.code}
                required
              />
            </FormField>
            <AccessFields
              people={people}
              members={members}
              onMembersChange={setMembers}
              isOpen={isOpen}
              onOpenChange={setIsOpen}
              error={error}
            />
            <EndField endsOn={project.endsOn} error={error} />
          </>
        )}
      </FormSection>
      <FormFooter
        label="Save changes"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}

/** When someone joins or leaves on another day. */
export function MoveProjectPage() {
  const { projectId = "" } = useParams()
  const { data: project, ...query } = useQuery(projectQuery(projectId))
  const backTo = `/projects/${projectId}`
  const error =
    query.error ??
    (project && !project.about ? new Refused({ error: "not_found" }) : null)

  return (
    <Modal title="Change date" parent={backTo} kind="dialog">
      {error ? (
        <LoadProblem error={error} retry={query.refetch} />
      ) : project ? (
        <MoveProjectForm project={project} backTo={backTo} />
      ) : (
        <Loading>
          <FormSkeleton fields={1} />
        </Loading>
      )}
    </Modal>
  )
}

function MoveProjectForm({
  project: { id, kind, about },
  backTo,
}: {
  project: ProjectDetails
  backTo: string
}) {
  const leave = useLeave()
  const { mutate, error, isPending, reset } = useChangeProject(id)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const date = readText(new FormData(event.currentTarget), "date")
    mutate({ type: "move", date }, { onSuccess: () => leave(backTo) })
  }

  return (
    <Form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      onChange={() => {
        if (error) reset()
      }}
    >
      <FormSection title="Change date">
        <FormField
          id="date"
          label={mainDayLabel(kind)}
          help="Tasks that aren't done move by the same number of days. This doesn't change the employee's record."
          problem={fieldProblem(error, "date", "Enter another date.")}
        >
          <Input
            id="date"
            name="date"
            type="date"
            defaultValue={about?.date}
            required
          />
        </FormField>
      </FormSection>
      <FormFooter
        label="Save date"
        error={error}
        isPending={isPending}
        cancelTo={backTo}
      />
    </Form>
  )
}

export function DescriptionField({
  description,
}: {
  description?: string | null
}) {
  return (
    <FormField
      id="description"
      label="Description (optional)"
      help="You can paste links to files, such as in OneDrive or SharePoint."
    >
      <Textarea
        id="description"
        name="description"
        placeholder="Such as: everything that has to happen before we move"
        defaultValue={description ?? undefined}
        maxLength={longestText}
      />
    </FormField>
  )
}

export function EndField({
  endsOn,
  error,
}: {
  endsOn?: string | null
  error: Error | null
}) {
  return (
    <FormField
      id="endsOn"
      label="Ends (optional)"
      problem={fieldProblem(error, "endsOn", "Enter a date.")}
    >
      <Input
        id="endsOn"
        name="endsOn"
        type="date"
        defaultValue={endsOn ?? undefined}
      />
    </FormField>
  )
}

/** Who works on a project, and who else can read it. */
export function AccessFields({
  people,
  members,
  onMembersChange,
  isOpen,
  onOpenChange,
  error,
}: {
  people: PersonLink[]
  members: PersonLink[]
  onMembersChange: (members: PersonLink[]) => void
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  error: Error | null
}) {
  return (
    <>
      <FormField
        id="members"
        label="Members (optional)"
        help="They see all of its tasks, and can add new ones."
        problem={fieldProblem(
          error,
          "members",
          `Choose people who work here now, at most ${mostMembers}.`
        )}
      >
        <PeopleSelect
          id="members"
          people={people}
          selected={members}
          onChange={onMembersChange}
        />
      </FormField>
      <CheckField
        id="isOpen"
        label="Everyone in the company can read it"
        help="Otherwise only you and the members see it."
        checked={isOpen}
        onChange={onOpenChange}
      />
    </>
  )
}
