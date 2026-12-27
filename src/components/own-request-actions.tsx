import { useState } from "react"
import { Link } from "react-router"

import {
  CancelLeaveDialog,
  WithdrawDialog,
} from "@/components/request-questions"
import { Button, buttonVariants } from "@/components/ui/button"
import { ownActions, titleOf, wordsOf } from "@/lib/request-words"
import { cn } from "@/lib/utils"
import type { RequestSummary } from "../../shared/requests"

/** What the person who sent a request can still do with it. */
export function OwnRequestActions({ request }: { request: RequestSummary }) {
  const [isAsking, setIsAsking] = useState(false)
  const { canWithdraw, canCancel } = ownActions(request)
  if (!canWithdraw && !canCancel) return null

  // A list has these buttons many times, so each one says what it is about.
  const about = `${titleOf(request)}, ${wordsOf(request)}`
  const label = canCancel ? "Cancel leave" : "Withdraw"
  const Question = canCancel ? CancelLeaveDialog : WithdrawDialog

  return (
    <>
      {canWithdraw && request.kind === "profile_change" && (
        <Link
          to={`/employees/${request.employee.code}/edit/${request.section}`}
          aria-label={`Change it: ${about}`}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          Change it
        </Link>
      )}
      <Button
        variant="outline"
        size="sm"
        aria-label={`${label}: ${about}`}
        onClick={() => setIsAsking(true)}
      >
        {label}
      </Button>
      <Question
        request={request}
        isOpen={isAsking}
        onOpenChange={setIsAsking}
      />
    </>
  )
}
