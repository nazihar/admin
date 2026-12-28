import { useEffect, useRef, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"

import { EmptyState } from "@/components/empty-state"
import { LoadProblem } from "@/components/load-problem"
import { PdfPages } from "@/components/pdf-pages"
import { SignatureMark } from "@/components/signature-mark"
import { Loading } from "@/components/skeletons"
import { Skeleton } from "@/components/ui/skeleton"
import { usePdf } from "@/hooks/use-pdf"
import { memoFileQuery, memoSignaturesQuery } from "@/lib/memo-api"
import type { Area, MemoDetails, MemoVersion } from "../../shared/memos"

/** The pages of one version, with the signatures that are there so far. */
export function MemoDocument({
  memo,
  version,
  zoom,
  onZoom,
  onPlace,
  children,
}: {
  memo: MemoDetails
  version: MemoVersion
  zoom?: number
  onZoom?: (zoom: number) => void
  /** Whether the place where this person signs is on the screen. */
  onPlace?: (isSeen: boolean) => void
  /** What else lies on a page, such as the review. */
  children?: (page: number) => ReactNode
}) {
  const file = useQuery({
    ...memoFileQuery(memo.id, version.pdf?.id ?? ""),
    enabled: version.pdf !== null,
  })
  const { pdf, error } = usePdf(file.data?.content)
  const signed = version.steps.filter(({ status }) => status === "signed")
  const signatures = useQuery({
    ...memoSignaturesQuery(memo.id, version.id, signed.length),
    enabled: signed.length > 0,
  })

  if (!version.pdf) return <EmptyState title="This file is gone" />
  if (file.error ?? error) {
    return <LoadProblem error={(file.error ?? error)!} retry={file.refetch} />
  }
  if (!pdf) {
    return (
      <Loading>
        <Skeleton className="aspect-[1/1.414] w-full" />
      </Loading>
    )
  }
  return (
    <>
      {signatures.error && (
        <LoadProblem error={signatures.error} retry={signatures.refetch} />
      )}
      <PdfPages pdf={pdf} zoom={zoom} onZoom={onZoom} hasText>
        {(page) => (
          <>
            {version.steps.map(({ id, box, person, status, answeredAt }) => {
              if (box?.page !== page) return null
              if (status === "signed" && answeredAt) {
                return (
                  <SignatureMark
                    key={id}
                    box={box}
                    image={signatures.data?.[id]}
                    name={person.fullName}
                    signedAt={answeredAt}
                  />
                )
              }
              // Others stay empty. Only this person sees where they sign.
              return status === "waiting" && memo.isMyTurn ? (
                <OwnPlace key={id} box={box} onPlace={onPlace} />
              ) : null
            })}
            {children?.(page)}
          </>
        )}
      </PdfPages>
    </>
  )
}

const ownPlaceId = "where-you-sign"

/** Moves the page to where this person signs. */
export const goToOwnPlace = () =>
  document
    .getElementById(ownPlaceId)
    ?.scrollIntoView({ block: "center", inline: "center" })

function OwnPlace({
  box,
  onPlace,
}: {
  box: Area
  onPlace?: (isSeen: boolean) => void
}) {
  const place = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!place.current) return
    const watcher = new IntersectionObserver(([entry]) =>
      onPlace?.(entry.isIntersecting)
    )
    watcher.observe(place.current)
    return () => watcher.disconnect()
  }, [onPlace])

  return (
    <div
      ref={place}
      id={ownPlaceId}
      className="pointer-events-none absolute flex items-center justify-center rounded-sm border-2 border-dashed border-blue-600 text-center text-[0.625rem] leading-tight text-blue-900"
      style={{
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${box.width * 100}%`,
        height: `${box.height * 100}%`,
      }}
    >
      You sign here
    </div>
  )
}
