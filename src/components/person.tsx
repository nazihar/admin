import type { ComponentProps } from "react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { initials } from "@/lib/initials"

/** Hidden from screen readers, because the name is always next to it. */
export function PersonAvatar({
  name,
  ...props
}: { name: string } & ComponentProps<typeof Avatar>) {
  return (
    <Avatar aria-hidden="true" {...props}>
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

/** Use this wherever a screen names a person. */
export function PersonName({ name }: { name: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <PersonAvatar name={name} size="sm" />
      <span className="min-w-0 break-words">{name}</span>
    </span>
  )
}
