import { Link } from "react-router"

import { FileItem } from "@/components/file-item"
import { StatusBadge } from "@/components/status-badge"
import { ItemGroup } from "@/components/ui/item"
import { documentKindLabels } from "@/lib/labels"
import type { EmployeeDocument } from "../../shared/documents"

export function DocumentItems({
  code,
  documents,
}: {
  code: string
  documents: EmployeeDocument[]
}) {
  return (
    <ItemGroup className="gap-2">
      {documents.map((document) => (
        <FileItem
          key={document.id}
          title={documentKindLabels[document.kind]}
          file={document}
          badge={document.isWaiting && <StatusBadge status="waitingHr" />}
          render={<Link to={`/employees/${code}/documents/${document.id}`} />}
        />
      ))}
    </ItemGroup>
  )
}
