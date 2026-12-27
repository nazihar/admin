import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Navigate, useParams } from "react-router"

import { EmptyState } from "@/components/empty-state"
import {
  ExpectedItem,
  IncompleteItem,
  UpcomingItem,
} from "@/components/home-items"
import { LoadProblem } from "@/components/load-problem"
import { Modal } from "@/components/modal"
import { ListSkeleton, Loading } from "@/components/skeletons"
import { ItemGroup } from "@/components/ui/item"
import { WarrantyItem } from "@/components/warranty-item"
import { homeQuery, useIsHr } from "@/lib/api"
import { homeLists, type HomeList } from "@/lib/home-lists"
import { expectedPeopleQuery } from "@/lib/project-api"
import type { Home } from "../../shared/home"

const isHomeList = (name: string): name is HomeList =>
  Object.hasOwn(homeLists, name)

/** All of a list that the home page shows only the first rows of. */
export function HomeListPage() {
  const { list = "" } = useParams()
  if (!isHomeList(list)) return <Navigate to="/" replace />

  return (
    <Modal title={homeLists[list]} parent="/" isDetails>
      {list === "joining" ? <Expected /> : <FromHome list={list} />}
    </Modal>
  )
}

function Expected() {
  const isHr = useIsHr()
  const { data, error, refetch } = useQuery({
    ...expectedPeopleQuery,
    enabled: isHr,
  })
  if (error) return <LoadProblem error={error} retry={refetch} />

  return (
    <Rows
      rows={(isHr ? data : [])?.map((person) => (
        <ExpectedItem
          key={`${person.kind} ${person.employee.code}`}
          person={person}
        />
      ))}
    />
  )
}

function FromHome({ list }: { list: Exclude<HomeList, "joining"> }) {
  const { data: home, error, refetch } = useQuery(homeQuery)
  if (error) return <LoadProblem error={error} retry={refetch} />

  return <Rows rows={home && rowsOf(home, list)} />
}

function rowsOf(
  { upcoming, incomplete = [], endingWarranties = [] }: Home,
  list: Exclude<HomeList, "joining">
): ReactNode[] {
  switch (list) {
    case "dates":
      return upcoming.map((entry) => (
        <UpcomingItem
          key={`${entry.kind} ${entry.date} ${entry.employee.code}`}
          entry={entry}
        />
      ))
    case "missing":
      return incomplete.map((record) => (
        <IncompleteItem key={record.employee.code} record={record} />
      ))
    case "warranties":
      return endingWarranties.map((warranty) => (
        <WarrantyItem key={warranty.id} warranty={warranty} />
      ))
  }
}

/** Without rows yet, it shows that they are loading. */
function Rows({ rows }: { rows: ReactNode[] | undefined }) {
  if (!rows) {
    return (
      <Loading>
        <ListSkeleton withAvatar />
      </Loading>
    )
  }
  if (rows.length === 0) return <EmptyState title="Nothing here now" />
  return <ItemGroup className="gap-2">{rows}</ItemGroup>
}
