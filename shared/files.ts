import type { UserName } from "./users"

export const largestFile = 10 * 1024 * 1024

/**
 * What Word itself can open and save through our server, which has to encrypt
 * the file then. More than this takes longer than Cloudflare's free plan allows.
 */
export const largestInWord = 4 * 1024 * 1024

/** Encrypting a file adds a version byte, a nonce and a check at the end. */
export const encryptionVersion = 1
export const nonceLength = 12
const extraBytes = 1 + nonceLength + 16
export const encryptedSize = (size: number) => size + extraBytes

/** What people can add. Nothing here can run as a program. */
export const fileTypes = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
} as const
export type FileType = keyof typeof fileTypes

export const typeNames = Object.keys(fileTypes) as FileType[]

export const isPicture = (type: FileType) => type.startsWith("image/")

/** The type that belongs to the end of a file's name, if it can be added. */
export function typeOfName(name: string): FileType | null {
  const [, end] = /.\.([a-z]+)$/.exec(name.toLowerCase()) ?? []
  const known = end === "jpeg" ? "jpg" : end
  return typeNames.find((type) => fileTypes[type] === known) ?? null
}

/** What the browser says about a file before it uploads it. */
export type NewFile = {
  name: string
  type: FileType
  /** In bytes, before it is encrypted. */
  size: number
  /** Its SHA-256, which tells whether the same file is already there. */
  fingerprint: string
}

/** What the browser needs to encrypt and send a file. */
export type Upload = { id: string; address: string; key: string }

/** What the browser needs to fetch and read a file. */
export type OpenedFile = {
  name: string
  type: FileType
  /** The address to send a file stays open for some minutes, also afterwards. */
  fingerprint: string
  address: string
  key: string
}

/** What files can belong to, besides the record of an employee. */
export const filePlaces = [
  "leave",
  "equipment",
  "office",
  "notice",
  "task",
] as const
export type FilePlace = (typeof filePlaces)[number]

/** For one request, thing, notice or task. */
export const mostAttached = 10

export type AttachedFile = {
  id: string
  name: string
  type: FileType
  size: number
  addedAt: string
  addedBy: UserName
  canRemove: boolean
}

export type AttachedFiles = { files: AttachedFile[]; canAdd: boolean }
