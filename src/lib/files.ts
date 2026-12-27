import { request } from "@/lib/api"
import {
  encryptionVersion,
  isPicture,
  largestFile,
  nonceLength,
  typeOfName,
  type FileType,
  type NewFile,
  type OpenedFile,
  type Upload,
} from "../../shared/files"

// Files are encrypted here, so the storage never sees what is in them. They go
// straight to the storage and back, at private addresses from our server.

/** For the attribute of a file input. */
export const acceptedFiles = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx"

const longestSide = 2000

/** A file that is ready to be sent, with what the server wants to know. */
export type ReadyFile = { about: NewFile; content: Blob }

export type FileProblem = "type" | "size" | "unreadable"
export class BadFile extends Error {
  readonly problem: FileProblem
  constructor(problem: FileProblem) {
    super(problem)
    this.name = "BadFile"
    this.problem = problem
  }
}

/** Checks a file, and makes a picture smaller. */
export async function prepareFile(file: File): Promise<ReadyFile> {
  let type = typeOfName(file.name)
  if (!type) throw new BadFile("type")
  let name = file.name
  let content: Blob = file
  if (isPicture(type)) {
    content = await shrinkPicture(file)
    type = "image/jpeg"
    name = `${name.replace(/\.[^.]*$/, "")}.jpg`
  }
  if (content.size > largestFile) throw new BadFile("size")
  if (content.size === 0) throw new BadFile("unreadable")

  const fingerprint = await fingerprintOf(await content.arrayBuffer())
  return { content, about: { name, type, size: content.size, fingerprint } }
}

async function fingerprintOf(content: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", content)
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

/**
 * Drawing it again also leaves out what a phone hides in a picture, such as
 * the place it was taken.
 */
async function shrinkPicture(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new BadFile("unreadable")
  })
  try {
    const scale = Math.min(
      1,
      longestSide / Math.max(picture.width, picture.height)
    )
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(picture.width * scale))
    canvas.height = Math.max(1, Math.round(picture.height * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new BadFile("unreadable")
    context.fillStyle = "white"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = "high"
    context.drawImage(picture, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new BadFile("unreadable"))),
        "image/jpeg",
        0.8
      )
    )
  } finally {
    picture.close()
  }
}

/** Sends a file for the place that this path belongs to. */
export async function sendFile(
  path: string,
  { content }: ReadyFile,
  values: unknown
): Promise<void> {
  const upload = await request<Upload>(path, "POST", values)
  const response = await fetch(upload.address, {
    method: "PUT",
    body: await encryptFile(upload.key, await content.arrayBuffer()),
  })
  if (!response.ok) throw new Error("The storage refused the file")
  await request<void>(`${path}/${upload.id}/finish`, "POST")
}

export type ReadFile = { name: string; type: FileType; content: Blob }

/** Fetches a file and makes it readable. The server writes down who did. */
export async function readFile(path: string, id: string): Promise<ReadFile> {
  const { name, type, fingerprint, address, key } = await request<OpenedFile>(
    `${path}/${id}/open`,
    "POST"
  )
  const content = await decryptFile(key, await fetchOnce(id, address))
  // Whoever sent it could still exchange it for some minutes.
  if ((await fingerprintOf(content)) !== fingerprint) {
    throw new Error("This isn't the file that was added")
  }
  return { name, type, content: new Blob([content], { type }) }
}

const importKey = (key: string, use: KeyUsage) =>
  crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(key), (letter) => letter.charCodeAt(0)),
    "AES-GCM",
    false,
    [use]
  )

export async function encryptFile(
  key: string,
  content: ArrayBuffer
): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = crypto.getRandomValues(new Uint8Array(nonceLength))
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    await importKey(key, "encrypt"),
    content
  )
  const all = new Uint8Array(1 + nonceLength + encrypted.byteLength)
  all[0] = encryptionVersion
  all.set(nonce, 1)
  all.set(new Uint8Array(encrypted), 1 + nonceLength)
  return all
}

/** Throws if a single byte is different. */
export async function decryptFile(
  key: string,
  stored: ArrayBuffer
): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(stored)
  if (bytes[0] !== encryptionVersion) throw new Error("Unknown encryption")
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(1, 1 + nonceLength) },
    await importKey(key, "decrypt"),
    bytes.slice(1 + nonceLength)
  )
}

const cacheName = "files"
const mostKept = 30

/**
 * Keeps the last files on this device, so they aren't downloaded again. They
 * stay encrypted, and only the server gives out their keys, each time anew.
 */
async function fetchOnce(id: string, address: string): Promise<ArrayBuffer> {
  // A browser can refuse to keep things, such as in a private window.
  const cache = await caches.open(cacheName).catch(() => null)
  const name = `/kept-files/${id}`
  const kept = await cache?.match(name)
  if (kept) return kept.arrayBuffer()

  const response = await fetch(address)
  if (!response.ok) throw new Error("The storage didn't give the file")
  const content = await response.arrayBuffer()
  if (cache) {
    try {
      await cache.put(name, new Response(content))
      const old = (await cache.keys()).slice(0, -mostKept)
      await Promise.all(old.map((entry) => cache.delete(entry)))
    } catch {
      // The device is full. The file still opens.
    }
  }
  return content
}

/** Such as "0.4 MB" or "12 KB". */
export const formatFileSize = (size: number) =>
  size < 100_000
    ? `${Math.max(1, Math.round(size / 1024))} KB`
    : `${(size / 1024 / 1024).toFixed(1)} MB`
