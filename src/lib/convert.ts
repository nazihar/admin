import bangla from "@/assets/fonts/noto-sans-bengali-400.ttf?url"
import banglaBold from "@/assets/fonts/noto-sans-bengali-700.ttf?url"
import { converterVersion } from "../../shared/converter"

// LibreOffice itself, in the browser, so a Word file never leaves this
// computer to become a PDF. It is 80 MB, which the browser keeps afterwards,
// and needs about 700 MB of memory while it works, so not on phones.

const folder = `/converter/${converterVersion}`

/** Without a computer's memory or an up-to-date browser, it can't work. */
export const canConvert = () =>
  window.crossOriginIsolated &&
  typeof DecompressionStream === "function" &&
  !window.matchMedia("(pointer: coarse) and (max-width: 1023px)").matches

export type ConvertStep =
  { step: "download"; share: number } | { step: "start" } | { step: "convert" }

async function fetchPart(path: string): Promise<Response> {
  const response = await fetch(`${folder}/${path}`)
  // For a file that isn't there, the server gives the page itself.
  const isPage = response.headers.get("Content-Type")?.includes("text/html")
  if (!response.ok || isPage) throw new Error(`The converter lacks ${path}`)
  return response
}

/** Fetches both large files, which are cut into packed pieces. */
async function download(
  onShare: (share: number) => void
): Promise<{ wasm: Blob; data: Blob }> {
  const pieces = (await (await fetchPart("pieces.json")).json()) as Record<
    string,
    string[]
  >
  const count = Object.values(pieces).flat().length
  let done = 0
  const fetchPiece = async (name: string) => {
    const piece = await (await fetchPart(name)).blob()
    onShare(++done / count)
    return piece
  }
  const load = async (name: string, type: string) => {
    const packed = new Blob(await Promise.all(pieces[name].map(fetchPiece)))
    const stream = packed.stream().pipeThrough(new DecompressionStream("gzip"))
    return new Response(stream, { headers: { "Content-Type": type } }).blob()
  }
  const [wasm, data] = await Promise.all([
    load("soffice.wasm", "application/wasm"),
    load("soffice.data", "application/octet-stream"),
  ])
  return { wasm, data }
}

const loadFont = async (address: string, filename: string) => ({
  filename,
  data: await (await fetch(address)).arrayBuffer(),
})

type Message = {
  type: string
  id?: number
  error?: string
  data?: Uint8Array<ArrayBuffer>
}

/** LibreOffice in its worker, which answers one question after the other. */
class Converter {
  private readonly worker = new Worker(`${folder}/converter.js`)
  private count = 0

  /** Throws a StoppedError if there is no answer in time, in seconds. */
  ask(question: object, limit: number): Promise<Message> {
    const id = ++this.count
    return new Promise((resolve, reject) => {
      const { worker } = this
      const late = setTimeout(
        () => finish(() => reject(new StoppedError())),
        limit * 1000
      )
      function finish(end: () => void) {
        clearTimeout(late)
        worker.removeEventListener("message", hear)
        worker.removeEventListener("error", fail)
        end()
      }
      function hear({ data }: MessageEvent<Message>) {
        if (data.id !== id || data.type === "progress") return
        finish(() =>
          data.type === "error"
            ? reject(new Error(`LibreOffice: ${data.error}`))
            : resolve(data)
        )
      }
      function fail() {
        finish(() => reject(new Error("The converter didn't load")))
      }
      worker.addEventListener("message", hear)
      worker.addEventListener("error", fail)
      worker.postMessage({ ...question, id })
    })
  }

  /** Also gives its memory back. */
  stop() {
    this.worker.terminate()
  }
}

class StoppedError extends Error {
  constructor() {
    super("The converter stopped answering")
    this.name = "StoppedError"
  }
}

async function getParts(onStep: (step: ConvertStep) => void) {
  onStep({ step: "download", share: 0 })
  const [{ wasm, data }, fonts] = await Promise.all([
    download((share) => onStep({ step: "download", share })),
    Promise.all([
      loadFont(bangla, "NotoSansBengali-Regular.ttf"),
      loadFont(banglaBold, "NotoSansBengali-Bold.ttf"),
    ]),
  ])
  return { wasm, data, fonts }
}

async function start(
  { wasm, data, fonts }: Awaited<ReturnType<typeof getParts>>,
  limit: number
): Promise<Converter> {
  const addresses = [wasm, data].map((part) => URL.createObjectURL(part))
  const converter = new Converter()
  try {
    await converter.ask(
      {
        type: "init",
        sofficeJs: `${folder}/soffice.js`,
        sofficeWorkerJs: `${folder}/soffice.worker.js`,
        sofficeWasm: addresses[0],
        sofficeData: addresses[1],
        fonts,
      },
      limit
    )
    return converter
  } catch (error) {
    converter.stop()
    throw error
  } finally {
    addresses.forEach((address) => URL.revokeObjectURL(address))
  }
}

/** People often change something and try again, so it stays for a while. */
let ready: Converter | null = null
let resting: ReturnType<typeof setTimeout> | undefined
const restsFor = 5 * 60 * 1000

/**
 * In our tests LibreOffice stopped forever about once in twenty times, while
 * it started. Then a new one gets the work, with more time in case the
 * computer is only slow. In seconds.
 */
const limits = [12, 30, 80]

/** Turns a Word file into a PDF. Throws if it can't. */
export async function convertToPdf(
  file: Blob,
  onStep: (step: ConvertStep) => void
): Promise<Blob> {
  let parts: Awaited<ReturnType<typeof getParts>> | undefined
  for (const limit of limits) {
    // While it works, another file gets a converter of its own.
    clearTimeout(resting)
    let converter = ready
    ready = null
    try {
      if (!converter) {
        parts ??= await getParts(onStep)
        onStep({ step: "start" })
        converter = await start(parts, limit)
      }
      onStep({ step: "convert" })
      const { data } = await converter.ask(
        {
          type: "convert",
          inputData: new Uint8Array(await file.arrayBuffer()),
          inputExt: "docx",
          outputFormat: "pdf",
        },
        limit
      )
      if (!data || String.fromCharCode(...data.slice(0, 5)) !== "%PDF-") {
        throw new Error("The converter made no PDF")
      }
      rest(converter)
      return new Blob([data], { type: "application/pdf" })
    } catch (error) {
      // It can be in any state now.
      converter?.stop()
      if (!(error instanceof StoppedError)) throw error
    }
  }
  throw new StoppedError()
}

function rest(converter: Converter) {
  clearTimeout(resting)
  ready?.stop()
  ready = converter
  resting = setTimeout(() => {
    ready?.stop()
    ready = null
  }, restsFor)
}
