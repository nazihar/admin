import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"

import { request, sendPicture } from "@/lib/api"
import type { OwnSignature } from "../../shared/memos"

export const ownSignatureQuery = queryOptions({
  queryKey: ["signature"],
  queryFn: () => request<OwnSignature | null>("/signature"),
})

/** Without a picture, it removes the one that is there. */
export function useSaveSignature() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (picture: Blob | null) => sendPicture("/signature", picture),
    onSuccess: () => queryClient.invalidateQueries(ownSignatureQuery),
  })
}
