import { FileImageIcon, FileTextIcon } from "lucide-react"
import { Link } from "react-router"

import { StatusBadge } from "@/components/status-badge"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { formatFileSize } from "@/lib/files"
import { formatDay } from "@/lib/format"
import { documentKindLabels } from "@/lib/labels"
import type { EmployeeDocument } from "../../shared/documents"
import { isPicture } from "../../shared/files"

export function DocumentItems({
  code,
  documents,
}: {
  code: string
  documents: EmployeeDocument[]
}) {
  return (
    <ItemGroup className="gap-2">
      {documents.map(({ id, kind, name, type, size, addedAt, isWaiting }) => (
        <div role="listitem" key={id}>
          <Item
            variant="outline"
            size="sm"
            render={<Link to={`/employees/${code}/documents/${id}`} />}
          >
            <ItemMedia variant="icon">
              {isPicture(type) ? <FileImageIcon /> : <FileTextIcon />}
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{documentKindLabels[kind]}</ItemTitle>
              <ItemDescription className="break-all">
                {name}, {formatFileSize(size)}, {formatDay(addedAt)}
              </ItemDescription>
            </ItemContent>
            {isWaiting && (
              <ItemActions>
                <StatusBadge status="waitingHr" />
              </ItemActions>
            )}
          </Item>
        </div>
      ))}
    </ItemGroup>
  )
}
