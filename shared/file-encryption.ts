import { encryptionVersion, nonceLength } from "./files"

// How a file is encrypted before it goes to the storage. The storage only gets
// what comes out of here.

/** SHA-256, to know later that it is still the same file. */
export async function fingerprintOf(content: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", content)
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
}

const importKey = (key: string, use: "encrypt" | "decrypt") =>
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
