// Encrypts the numbers that must stay unreadable in the database and its
// backups. Without the key, nobody can read them again.

const version = 1
const nonceLength = 12
const shortestKey = 40

async function importKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < shortestKey) {
    throw new Error("ID_ENCRYPTION_KEY is missing or too short")
  }
  const bytes = new TextEncoder()
  const material = await crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    "HKDF",
    false,
    ["deriveKey"]
  )
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(),
      info: bytes.encode("official-ids"),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
}

/** The place ties a value to its row and column, so it can't be moved. */
const settings = (nonce: Uint8Array<ArrayBuffer>, place: string) => ({
  name: "AES-GCM",
  iv: nonce,
  additionalData: new TextEncoder().encode(place),
})

/** Gives a version byte, then the nonce, then the encrypted text. */
export async function encrypt(
  secret: string | undefined,
  place: string,
  text: string
): Promise<Uint8Array> {
  const key = await importKey(secret)
  const nonce = crypto.getRandomValues(new Uint8Array(nonceLength))
  const encrypted = await crypto.subtle.encrypt(
    settings(nonce, place),
    key,
    new TextEncoder().encode(text)
  )
  return new Uint8Array([version, ...nonce, ...new Uint8Array(encrypted)])
}

export async function decrypt(
  secret: string | undefined,
  place: string,
  stored: Uint8Array
): Promise<string> {
  const bytes = Uint8Array.from(stored)
  if (bytes[0] !== version) throw new Error("Unknown encryption version")
  const key = await importKey(secret)
  const text = await crypto.subtle.decrypt(
    settings(bytes.slice(1, 1 + nonceLength), place),
    key,
    bytes.slice(1 + nonceLength)
  )
  return new TextDecoder().decode(text)
}
