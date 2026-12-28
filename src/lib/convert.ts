import bangla from "@/assets/fonts/noto-sans-bengali-400.ttf?url"
import banglaBold from "@/assets/fonts/noto-sans-bengali-700.ttf?url"
import { loadLargeFiles } from "@/lib/converter-files"
import { converterFolder as folder } from "../../shared/converter"

// LibreOffice itself, in the browser, so a Word file never leaves this
// computer to become a PDF. It is 80 MB, which the browser keeps (see
// converter-files.ts), and needs about 700 MB of memory while it works, so
// not on phones.

export type ConvertStep = "download" | "start" | "convert"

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

async function getParts() {
  const [{ wasm, data }, fonts] = await Promise.all([
    loadLargeFiles(),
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
        onStep("download")
        parts ??= await getParts()
        onStep("start")
        converter = await start(parts, limit)
      }
      onStep("convert")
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
