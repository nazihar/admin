import { useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Outlet, useOutletContext, useParams } from "react-router"

import { ChooseMemo } from "@/components/choose-start"
import { LoadProblem } from "@/components/load-problem"
import { Modal, useLeave } from "@/components/modal"
import { PageHeader } from "@/components/page-header"
import { Refused } from "@/lib/api"
import {
  memoTemplatesQuery,
  templateDraftQuery,
  useStartTemplate,
} from "@/lib/memo-api"
import { memoProblem } from "@/lib/memo-words"
import {
  parentsFor,
  PrepareMemo,
  PrepareSaved,
  PrepareSkeleton,
  type Editing,
  type TemplateUse,
} from "@/pages/prepare-memo"

const newTemplate: TemplateUse = { id: null, isResumed: false }
const newPath = "/settings/memos/new"

/** A template is prepared on the same page as a memo. */
export function NewMemoTemplatePage() {
  const { data, error, refetch, isFetchedAfterMount } =
    // An unfinished one can be newer than the list that was just open.
    useQuery({ ...memoTemplatesQuery, staleTime: 0 })
  const problem =
    error ??
    (data && !data.canChange ? new Refused({ error: "not_allowed" }) : null)

  if (problem) {
    return (
      <>
        <PageHeader parents={parentsFor(newTemplate)} page="New template" />
        <LoadProblem error={problem} retry={refetch} />
      </>
    )
  }
  if (!data || !isFetchedAfterMount) {
    return <PrepareSkeleton template={newTemplate} />
  }
  return <NewTemplate unfinished={data.ownDraft} />
}

type Filling = { start: (memo: string) => Promise<void> }

function NewTemplate({ unfinished }: { unfinished: string | null }) {
  const [opened, setOpened] = useState({
    draftId: unfinished,
    isResumed: unfinished !== null,
  })
  const editing = useRef<Editing | null>(null)
  const { mutateAsync } = useStartTemplate()
  const template = { ...newTemplate, isResumed: opened.isResumed, editing }

  const filling: Filling = {
    async start(memo) {
      const form = editing.current
      await form?.stop()
      try {
        const replaces = form?.draftId() ?? opened.draftId
        const { id } = await mutateAsync({ memo, replaces })
        setOpened({ draftId: id, isResumed: false })
      } catch (error) {
        form?.goOn()
        throw error
      }
    },
  }

  return (
    <>
      {opened.draftId ? (
        <PrepareSaved
          key={opened.draftId}
          id={opened.draftId}
          template={template}
        />
      ) : (
        <PrepareMemo memo={null} template={template} />
      )}
      <Outlet context={filling} />
    </>
  )
}

/** Over the page of a new template, which it fills in. */
export function NewTemplateFromMemo() {
  return (
    <Modal
      title="Use one of your memos"
      about="Its document, approvers and signature places are copied."
      parent={newPath}
    >
      <FromMemo />
    </Modal>
  )
}

function FromMemo() {
  const leave = useLeave()
  const { start } = useOutletContext<Filling>()
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  async function choose(memo: string) {
    setIsPending(true)
    setError(null)
    try {
      await start(memo)
      leave(newPath)
    } catch (error) {
      setError(error as Error)
      setIsPending(false)
    }
  }

  return (
    <ChooseMemo
      onChoose={(memo) => void choose(memo)}
      isPending={isPending}
      problem={memoProblem(error)}
    />
  )
}

/** Nobody else sees a change before it is saved. */
export function EditMemoTemplatePage() {
  const { id = "" } = useParams()
  return <EditTemplate key={id} id={id} />
}

function EditTemplate({ id }: { id: string }) {
  const { data, error, refetch } = useQuery(templateDraftQuery(id))
  const template = { id, isResumed: data?.isResumed ?? false }

  if (error) {
    return (
      <>
        <PageHeader parents={parentsFor(template)} page="Template" />
        <LoadProblem error={error} retry={refetch} />
      </>
    )
  }
  return data ? (
    <PrepareSaved id={data.id} template={template} />
  ) : (
    <PrepareSkeleton template={template} />
  )
}
