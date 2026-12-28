import { useEffect, useSyncExternalStore } from "react"

import { converterFolder as folder } from "../../shared/converter"
import { canConvert } from "@/lib/can-convert"

// The two large files of LibreOffice, about 80 MB, cut into packed pieces.
// People who write memos get them before they choose a Word file. They are
// kept apart from the browser's ordinary cache, which can turn away files of
// this size or drop them for others at any time.

const cachePrefix = "converter "
const cacheName = cachePrefix + folder

type Piece = { name: string; size: number }
type LargeFile = "soffice.wasm" | "soffice.data"
type Pieces = Record<LargeFile, Piece[]>

/** How much of the running download is here, or null while there is none. */
let share: number | null = null
const listeners = new Set<() => void>()

function setShare(next: number | null) {
  if (next === share) return
  share = next
  listeners.forEach((listener) => listener())
}

export const useDownloadShare = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => share
  )

const addressOf = (name: string) => `${folder}/${name}`

async function fetchPart(path: string, options?: RequestInit) {
  const response = await fetch(addressOf(path), options)
  // For a file that isn't there, the server gives the page itself.
  const isPage = response.headers.get("Content-Type")?.includes("text/html")
  if (!response.ok || isPage) throw new Error(`The converter lacks ${path}`)
  return response
}

// A browser can refuse to keep things, such as in a private window.
const openCache = () => caches.open(cacheName).catch(() => null)

async function fetchPiece(
  cache: Cache | null,
  { name }: Piece,
  onBytes: (count: number) => void
): Promise<Blob> {
  // Kept in one place only, so it doesn't fill the disk twice.
  const response = await fetchPart(name, cache ? { cache: "no-store" } : {})
  if (!response.body) throw new Error(`The converter lacks ${name}`)
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      onBytes(chunk.byteLength)
      controller.enqueue(chunk)
    },
  })
  const piece = await new Response(response.body.pipeThrough(counter)).blob()
  // The device can be full. This one still works then.
  await cache?.put(addressOf(name), new Response(piece)).catch(() => undefined)
  return piece
}

/** Reads the pieces of a large file, in their order. */
type ReadPieces = (name: LargeFile) => Promise<Blob[]>

/** Downloads what isn't here yet. */
async function getPieces(): Promise<ReadPieces> {
  const pieces = (await (await fetchPart("packed.json")).json()) as Pieces
  const cache = await openCache()
  const missing: Piece[] = []
  for (const piece of Object.values(pieces).flat()) {
    if (!(await cache?.match(addressOf(piece.name)))) missing.push(piece)
  }
  const fresh = new Map<string, Blob>()
  if (missing.length > 0) {
    const size = missing.reduce((sum, piece) => sum + piece.size, 0)
    let done = 0
    setShare(0)
    // After a failure the others still finish, so the next try is shorter.
    const results = await Promise.allSettled(
      missing.map(async (piece) => {
        const blob = await fetchPiece(cache, piece, (count) => {
          done += count
          // In whole percents, or the page would draw itself all the time.
          setShare(Math.floor((done / size) * 100) / 100)
        })
        fresh.set(piece.name, blob)
      })
    )
    const failed = results.find(({ status }) => status === "rejected")
    if (failed)
      throw new Error("The converter didn't download", { cause: failed })
  }
  await forgetOthers()
  return (file) =>
    Promise.all(
      pieces[file].map(async ({ name }) => {
        const piece =
          fresh.get(name) ??
          (await (await cache?.match(addressOf(name)))?.blob())
        if (!piece) throw new Error(`The browser dropped ${name}`)
        return piece
      })
    )
}

/** An earlier version is of no use anymore. */
async function forgetOthers() {
  const names = await caches.keys().catch(() => [])
  await Promise.all(
    names
      .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name))
  )
}

let running: ReturnType<typeof getPieces> | null = null

/** Whoever asks during a download gets the same one. */
function getPiecesOnce() {
  running ??= getPieces().finally(() => {
    running = null
    setShare(null)
  })
  return running
}

/** Both large files, unpacked. */
export async function loadLargeFiles(): Promise<{ wasm: Blob; data: Blob }> {
  const readPieces = await getPiecesOnce()
  const unpack = async (name: LargeFile, type: string) => {
    const stream = new Blob(await readPieces(name))
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
    return new Response(stream, { headers: { "Content-Type": type } }).blob()
  }
  try {
    const [wasm, data] = await Promise.all([
      unpack("soffice.wasm", "application/wasm"),
      unpack("soffice.data", "application/octet-stream"),
    ])
    return { wasm, data }
  } catch (error) {
    // Kept damaged, they would fail every time. The next try gets new ones.
    await caches.delete(cacheName).catch(() => false)
    throw error
  }
}

/**
 * Downloads the converter in advance, without starting it, because it needs a
 * lot of memory. If this fails, choosing a Word file tries again.
 */
export function useConverterInAdvance(isNeeded: boolean) {
  useEffect(() => {
    if (isNeeded && canConvert()) getPiecesOnce().catch(() => undefined)
  }, [isNeeded])
}

const quietAfter = 10_000

/**
 * The same for people who have written a memo before, soon after they opened
 * the tool, once their page had time to load. With the tool open in several
 * tabs, only one of them does it.
 */
export function useConverterCheck(isNeeded: boolean) {
  useEffect(() => {
    if (!isNeeded || !canConvert()) return
    const timer = setTimeout(() => {
      navigator.locks
        .request(cacheName, { ifAvailable: true }, async (lock) => {
          if (lock) await getPiecesOnce()
        })
        .catch(() => undefined)
    }, quietAfter)
    return () => clearTimeout(timer)
  }, [isNeeded])
}
