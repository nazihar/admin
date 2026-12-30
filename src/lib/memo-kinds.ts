import type { MemoKind } from "../../shared/memos"

// The three ways to approve a memo, in the words of the screens.

export const memoKindWords: Record<
  MemoKind,
  {
    label: string
    help: string
    /** For a template, which someone else uses. */
    templateHelp?: string
    /** Above the people. */
    people: string
  }
> = {
  sign: {
    label: "Sign in the app",
    help: "Everyone puts their signature on the page here.",
    people: "Who signs, in this order",
  },
  approve: {
    label: "Approve only",
    help: "Everyone presses Approve. The page needs no signatures.",
    people: "Who approves, in this order",
  },
  paper: {
    label: "Sign on paper",
    help: "Everyone approves here first. Then you print it, get the signatures and add the scan.",
    templateHelp:
      "Everyone approves here first. Then the writer prints it, gets the signatures and adds the scan.",
    people: "Who approves and signs, in this order",
  },
}
