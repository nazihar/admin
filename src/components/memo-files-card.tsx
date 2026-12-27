import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { PaperclipIcon } from "lucide-react"

import { LoadProblem } from "@/components/load-problem"
import { OpenedFile } from "@/components/opened-file"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { formatFileSize } from "@/lib/files"
import { memoFileQuery } from "@/lib/memo-api"
import type { MemoFile } from "../../shared/memos"

/** The attachments of one version. A file is fetched when someone opens it. */
export function MemoFilesCard({
  memoId,
  files,
}: {
  memoId: string
  files: MemoFile[]
}) {
  const [opened, setOpened] = useState<MemoFile | null>(null)
  if (files.length === 0) return null

  return (
    <Card role="group" aria-label="Attachments">
      <CardHeader className="border-b">
        <CardTitle>Attachments</CardTitle>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {files.map((file) => (
            <div key={file.id} role="listitem">
              <Item
                variant="outline"
                size="sm"
                render={
                  <button type="button" onClick={() => setOpened(file)} />
                }
              >
                <ItemMedia variant="icon">
                  <PaperclipIcon />
                </ItemMedia>
                <ItemContent className="min-w-0 text-left">
                  <ItemTitle className="break-all">{file.name}</ItemTitle>
                  <ItemDescription>{formatFileSize(file.size)}</ItemDescription>
                </ItemContent>
              </Item>
            </div>
          ))}
        </ItemGroup>
      </CardContent>
      <Dialog open={opened !== null} onOpenChange={() => setOpened(null)}>
        <DialogContent>
          {opened && <ShowFile memoId={memoId} file={opened} />}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function ShowFile({ memoId, file }: { memoId: string; file: MemoFile }) {
  const { data, error, refetch } = useQuery(memoFileQuery(memoId, file.id))

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 break-all">{file.name}</DialogTitle>
      </DialogHeader>
      {error ? (
        <LoadProblem error={error} retry={refetch} />
      ) : data ? (
        <OpenedFile file={data} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Opening the file…
        </p>
      )}
    </>
  )
}
