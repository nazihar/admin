import { AwsClient } from "aws4fetch"

/** Neon keeps files where the database is. See docs/setup.md. */
export const region = "ap-southeast-1"
export const bucketName = "files"

const secondsToUpload = 10 * 60
const secondsToOpen = 60

/**
 * Where files are kept. Only this part knows that it is Neon, so that files can
 * move to another service later. It never sees names or readable content: files
 * are encrypted before they are sent.
 */
export type FileStore = {
  /** A private address that takes one file of exactly this size, in bytes. */
  uploadAddress: (id: string, size: number) => Promise<string>
  /** A private address that gives the file, for about a minute. */
  openAddress: (id: string) => Promise<string>
  /** In bytes, or null if the file isn't there. */
  sizeOf: (id: string) => Promise<number | null>
  /** What is there, still encrypted. Only for files that Word opens. */
  read: (id: string) => Promise<ArrayBuffer>
  write: (id: string, encrypted: Uint8Array<ArrayBuffer>) => Promise<void>
  /** Also fine if the file isn't there. */
  remove: (id: string) => Promise<void>
}

export type NeonFilesKey = {
  /** The branch's own address, such as https://br-….neon.tech */
  address: string
  keyId: string
  key: string
}

export const neonClient = ({ keyId, key }: NeonFilesKey) =>
  new AwsClient({
    accessKeyId: keyId,
    secretAccessKey: key,
    service: "s3",
    region,
    // Someone waits for the answer.
    retries: 2,
  })

export const bucketAddress = ({ address }: NeonFilesKey) =>
  `${address.replace(/\/+$/, "")}/${bucketName}`

export function neonFiles(settings: NeonFilesKey): FileStore {
  const client = neonClient(settings)
  const addressOf = (id: string) => `${bucketAddress(settings)}/${id}`

  async function sign(
    id: string,
    seconds: number,
    method: "GET" | "PUT",
    headers?: Record<string, string>
  ) {
    const address = new URL(addressOf(id))
    address.searchParams.set("X-Amz-Expires", String(seconds))
    const { url } = await client.sign(address, {
      method,
      headers,
      // All headers, because the size isn't signed otherwise.
      aws: { signQuery: true, allHeaders: true },
    })
    return url
  }

  const unexpected = (method: string, { status }: Response) =>
    new Error(`Neon's file storage answered ${status} to ${method}`)

  return {
    uploadAddress: (id, size) =>
      sign(id, secondsToUpload, "PUT", { "Content-Length": String(size) }),

    openAddress: (id) => sign(id, secondsToOpen, "GET"),

    async sizeOf(id) {
      const response = await client.fetch(addressOf(id), { method: "HEAD" })
      if (response.status === 404) return null
      const size = response.headers.get("Content-Length")
      if (!response.ok || size === null) throw unexpected("HEAD", response)
      return Number(size)
    },

    async read(id) {
      const response = await client.fetch(addressOf(id))
      if (!response.ok) throw unexpected("GET", response)
      return response.arrayBuffer()
    },

    async write(id, encrypted) {
      const response = await client.fetch(addressOf(id), {
        method: "PUT",
        body: encrypted,
      })
      if (!response.ok) throw unexpected("PUT", response)
    },

    async remove(id) {
      const response = await client.fetch(addressOf(id), { method: "DELETE" })
      if (!response.ok && response.status !== 404) {
        throw unexpected("DELETE", response)
      }
    },
  }
}
