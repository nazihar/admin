import type { ComponentProps } from "react"
import { useQuery } from "@tanstack/react-query"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { photosQuery } from "@/lib/api"
import { initials } from "@/lib/initials"

type Person = {
  name: string
  /** Their employee ID, which leads to their photo. */
  code: string | null | undefined
}

/** Hidden from screen readers, because the name is always next to it. */
export function PersonAvatar({
  name,
  code,
  ...props
}: Person & ComponentProps<typeof Avatar>) {
  const { data: photos } = useQuery(photosQuery)
  const photo = code && photos?.[code]

  return (
    <Avatar aria-hidden="true" {...props}>
      {photo && <AvatarImage src={`/api/photos/${photo}`} alt="" />}
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

/** Use this wherever a screen names a person. */
export function PersonName({ name, code }: Person) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 align-middle">
      <PersonAvatar name={name} code={code} size="sm" />
      <span className="min-w-0 break-words">{name}</span>
    </span>
  )
}
