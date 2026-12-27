import type { ReactElement, ReactNode } from "react"
import { FileImageIcon, FileTextIcon } from "lucide-react"

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { formatFileSize } from "@/lib/files"
import { formatDay } from "@/lib/format"
import { isPicture, type FileType } from "../../shared/files"

/** Only its name and size. The file is fetched when someone opens it. */
export function FileItem({
  title,
  file: { name, type, size, addedAt },
  badge,
  render,
}: {
  /** What it is, where that is known. */
  title?: string
  file: { name: string; type: FileType; size: number; addedAt: string }
  badge?: ReactNode
  /** The link or button that opens it. */
  render: ReactElement
}) {
  const about = `${formatFileSize(size)}, ${formatDay(addedAt)}`

  return (
    <div role="listitem">
      <Item variant="outline" size="sm" render={render}>
        <ItemMedia variant="icon">
          {isPicture(type) ? <FileImageIcon /> : <FileTextIcon />}
        </ItemMedia>
        <ItemContent className="min-w-0 text-left">
          <ItemTitle className="break-all">{title ?? name}</ItemTitle>
          <ItemDescription className="break-all">
            {title ? `${name}, ${about}` : about}
          </ItemDescription>
        </ItemContent>
        {badge && <ItemActions>{badge}</ItemActions>}
      </Item>
    </div>
  )
}
