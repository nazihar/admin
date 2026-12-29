// The small part of WebDAV that desktop Word needs to open a file at an address
// and save it there: https://www.rfc-editor.org/rfc/rfc4918

export const wordMethods = [
  "OPTIONS",
  "HEAD",
  "GET",
  "PUT",
  "PROPFIND",
  "LOCK",
  "UNLOCK",
]

/** Without "2", which stands for locks, Word opens a file only for reading. */
const headers = {
  DAV: "1,2",
  "MS-Author-Via": "DAV",
  Allow: wordMethods.join(","),
}

export const answer = (status: number, more: Record<string, string> = {}) =>
  new Response(null, { status, headers: { ...headers, ...more } })

export type DavFile = {
  id: string
  type: string
  size: number
  storedAt: Date
}
export type DavLock = { token: string; until: Date }

/** Every save makes a new file, so its ID says whether it is the same. */
const stateOf = ({ id, storedAt }: Pick<DavFile, "id" | "storedAt">) => ({
  "Last-Modified": storedAt.toUTCString(),
  ETag: `"${id}"`,
})

const aboutFile = (file: DavFile) => ({
  "Content-Type": file.type,
  ...stateOf(file),
})

/** Or Word would take its own save for one of someone else. */
export const answerSaved = (file: Pick<DavFile, "id" | "storedAt">) =>
  answer(204, stateOf(file))

export const sendContent = (
  file: DavFile,
  content: ArrayBuffer | null
): Response =>
  new Response(content, {
    headers: {
      ...headers,
      ...aboutFile(file),
      "Content-Length": String(file.size),
      "Content-Disposition": "attachment",
    },
  })

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

const lockType =
  "<D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype>"

function lockWords(lock: DavLock | null): string {
  if (!lock) return "<D:lockdiscovery/>"
  const seconds = Math.max(
    0,
    Math.floor((lock.until.getTime() - Date.now()) / 1000)
  )
  return `<D:lockdiscovery><D:activelock>${lockType}<D:depth>0</D:depth><D:timeout>Second-${seconds}</D:timeout><D:locktoken><D:href>${escape(lock.token)}</D:href></D:locktoken></D:activelock></D:lockdiscovery>`
}

const xml = (status: number, body: string, more: Record<string, string> = {}) =>
  new Response(`<?xml version="1.0" encoding="utf-8"?>\n${body}`, {
    status,
    headers: {
      ...headers,
      "Content-Type": 'application/xml; charset="utf-8"',
      ...more,
    },
  })

const entry = (path: string, props: string) =>
  `<D:response><D:href>${escape(path)}</D:href><D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`

const fileEntry = (path: string, file: DavFile, lock: DavLock | null) => {
  const about = aboutFile(file)
  return entry(
    path,
    [
      "<D:resourcetype/>",
      `<D:getcontentlength>${file.size}</D:getcontentlength>`,
      `<D:getcontenttype>${about["Content-Type"]}</D:getcontenttype>`,
      `<D:getlastmodified>${about["Last-Modified"]}</D:getlastmodified>`,
      `<D:creationdate>${file.storedAt.toISOString()}</D:creationdate>`,
      `<D:getetag>${escape(about.ETag)}</D:getetag>`,
      `<D:supportedlock><D:lockentry>${lockType}</D:lockentry></D:supportedlock>`,
      lockWords(lock),
    ].join("")
  )
}

const list = (entries: string[]) =>
  xml(207, `<D:multistatus xmlns:D="DAV:">${entries.join("")}</D:multistatus>`)

export const describeFile = (
  path: string,
  file: DavFile,
  lock: DavLock | null
) => list([fileEntry(path, file, lock)])

/** Word also asks about the folder that the file seems to be in. */
export const describeFolder = (
  path: string,
  name: string,
  file: DavFile,
  lock: DavLock | null
) => {
  const folder = `${path.replace(/\/$/, "")}/`
  return list([
    entry(
      folder,
      "<D:resourcetype><D:collection/></D:resourcetype><D:getcontentlength>0</D:getcontentlength>"
    ),
    fileEntry(folder + name, file, lock),
  ])
}

export const describeLock = (lock: DavLock) =>
  xml(200, `<D:prop xmlns:D="DAV:">${lockWords(lock)}</D:prop>`, {
    "Lock-Token": `<${lock.token}>`,
  })

/** From "Lock-Token: <…>", or from "If: (<…>)" with a save. */
export const tokenIn = (header: string | null) =>
  /opaquelocktoken:[^>)\s]+/i.exec(header ?? "")?.[0] ?? null
