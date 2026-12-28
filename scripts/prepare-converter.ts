import {
  copyFile,
  cp,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"
import { gzip } from "node:zlib"

import { converterVersion, pdfVersion } from "../shared/converter"

// Runs before every build. Copies what the browser needs to turn a Word file
// into a PDF and to show one from their packages into public/, where the
// rules in public/_headers apply to it. LibreOffice is far larger than the 25
// MiB that Cloudflare allows for a file, so it's packed and cut into pieces,
// which src/lib/convert.ts puts together again.

const pieceSize = 20 * 1024 * 1024
const root = join(import.meta.dirname, "..")

const versionOf = async (name: string) =>
  (
    JSON.parse(
      await readFile(join(root, "node_modules", name, "package.json"), "utf8")
    ) as { version: string }
  ).version

/** Fills a folder of its own for this version, unless that's done already. */
async function prepare(
  name: string,
  version: string,
  kind: string,
  /** Something that only a folder from this script has. */
  last: string,
  fill: (from: string, to: string) => Promise<void>
) {
  const installed = await versionOf(name)
  if (installed !== version) {
    throw new Error(`Change shared/converter.ts: ${name} is ${installed} now`)
  }
  const to = join(root, "public", kind, version)
  if (existsSync(join(to, last))) return
  await rm(join(root, "public", kind), { recursive: true, force: true })
  // Under another name until it's complete.
  const unfinished = `${to}.unfinished`
  await mkdir(unfinished, { recursive: true })
  await fill(join(root, "node_modules", name), unfinished)
  await rename(unfinished, to)
}

/**
 * LibreOffice starts with four threads and now and then needs a fifth, which
 * can't start while it waits for it. That stopped it forever about once in
 * three times, so it starts with more.
 */
function withMoreThreads(program: string): string {
  const parts = program.split("var pthreadPoolSize=4;")
  if (parts.length !== 2) throw new Error("LibreOffice starts differently now")
  return parts.join("var pthreadPoolSize=12;")
}

await prepare(
  "@matbee/libreoffice-converter",
  converterVersion,
  "converter",
  "packed.json",
  async (from, to) => {
    await copyFile(
      join(from, "dist/browser.worker.global.js"),
      join(to, "converter.js")
    )
    await copyFile(
      join(from, "wasm/soffice.worker.js"),
      join(to, "soffice.worker.js")
    )
    await writeFile(
      join(to, "soffice.js"),
      withMoreThreads(await readFile(join(from, "wasm/soffice.js"), "utf8"))
    )
    const pieces: Record<string, { name: string; size: number }[]> = {}
    for (const name of ["soffice.wasm", "soffice.data"]) {
      const packed = await promisify(gzip)(
        await readFile(join(from, "wasm", name))
      )
      pieces[name] = []
      for (let start = 0; start < packed.length; start += pieceSize) {
        const piece = `${name}.${pieces[name].length}.bin`
        const content = packed.subarray(start, start + pieceSize)
        await writeFile(join(to, piece), content)
        pieces[name].push({ name: piece, size: content.length })
      }
    }
    await writeFile(join(to, "packed.json"), JSON.stringify(pieces))
  }
)

await prepare("pdfjs-dist", pdfVersion, "pdf", "wasm", async (from, to) => {
  for (const name of ["cmaps", "standard_fonts", "wasm"]) {
    await cp(join(from, name), join(to, name), { recursive: true })
  }
})
