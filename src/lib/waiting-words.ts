/** What a button says while it works, by how its label starts. */
const words: [start: string, waiting: string][] = [
  ["Sign in", "Signing in…"],
  ["Sign", "Signing…"],
  ["Send", "Sending…"],
  ["Email", "Sending…"],
  ["Publish", "Publishing…"],
  ["Import", "Importing…"],
  ["Remove", "Removing…"],
  ["Delete", "Deleting…"],
]

export const waitingWords = (label: unknown): string =>
  (typeof label === "string" &&
    words.find(([start]) => label.startsWith(start))?.[1]) ||
  "Saving…"
