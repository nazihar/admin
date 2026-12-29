import { useId } from "react"
import { Link } from "react-router"

import { RowList } from "@/components/row-list"
import { EmptyState } from "@/components/empty-state"
import { Modal } from "@/components/modal"
import { buttonVariants } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { useNewRequest } from "@/hooks/use-new-request"
import { requestTypesFor, type RequestType } from "@/lib/request-types"
import { cn } from "@/lib/utils"
import { NewOfficeRequest } from "@/pages/office-request-forms"
import { CorrectionForm } from "@/pages/request-correction"
import { OwnLeaveForm } from "@/pages/request-leave"
import type { Me } from "../../shared/employees"

/** Every kind of request in one drawer, which opens over any page. */
export function NewRequest({ me }: { me: Me }) {
  const { chosen, page } = useNewRequest()
  if (chosen === null) return null

  const groups = requestTypesFor(me)
  const type = groups
    .flatMap(({ types }) => types)
    .find(({ id, form }) => id === chosen && form !== null)

  return (
    <Modal title="New request" parent={page}>
      {groups.length === 0 ? (
        <EmptyState
          title="Not for this login"
          help="Only employees can send requests."
        />
      ) : type ? (
        <>
          <ChosenType type={type} />
          <TypeForm key={type.id} type={type} cancelTo={page} />
        </>
      ) : (
        groups.map((group) => <TypeGroup key={group.label} {...group} />)
      )}
    </Modal>
  )
}

function TypeGroup({ label, types }: { label: string; types: RequestType[] }) {
  const { pathTo } = useNewRequest()
  const titleId = useId()

  return (
    <section className="flex flex-col gap-2">
      <h3 id={titleId} className="text-sm font-medium">
        {label}
      </h3>
      <RowList aria-labelledby={titleId}>
        {types.map((type) => (
          <div key={type.id} role="listitem">
            <Item
              variant="outline"
              size="sm"
              // Back then leads to the page, not to this list.
              render={
                <Link
                  to={type.form === null ? type.page : pathTo(type.id)}
                  replace
                />
              }
            >
              <TypeWords type={type} />
            </Item>
          </div>
        ))}
      </RowList>
    </section>
  )
}

/** What had the focus before, in the list, is gone. */
const takeFocus = (link: HTMLAnchorElement | null) =>
  link?.focus({ preventScroll: true })

function ChosenType({ type }: { type: RequestType }) {
  const { pathTo } = useNewRequest()

  return (
    <Item variant="muted" size="sm">
      <TypeWords type={type} />
      <ItemActions>
        <Link
          to={pathTo()}
          replace
          ref={takeFocus}
          aria-label="Change the kind of request"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          Change
        </Link>
      </ItemActions>
    </Item>
  )
}

function TypeWords({ type }: { type: RequestType }) {
  const { label, icon: Icon, answeredBy } = type
  return (
    <>
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>{label}</ItemTitle>
        <ItemDescription>{answeredBy}</ItemDescription>
      </ItemContent>
    </>
  )
}

function TypeForm({ type, cancelTo }: { type: RequestType; cancelTo: string }) {
  switch (type.form) {
    case "leave":
      return <OwnLeaveForm cancelTo={cancelTo} />
    case "attendance":
      return <CorrectionForm onlyKind={type.kind} cancelTo={cancelTo} />
    case "office":
      return <NewOfficeRequest kind={type.kind} cancelTo={cancelTo} />
    case null:
      return null
  }
}
