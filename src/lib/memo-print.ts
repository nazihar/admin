import type { PDFDocument, PDFFont, PDFPage } from "@cantoo/pdf-lib"

import { formatDay, formatMoment } from "@/lib/format"
import { numberWithVersion, signerWords } from "@/lib/memo-words"
import {
  dateShare,
  type MemoDetails,
  type MemoEvent,
  type MemoOutcome,
  type MemoVersion,
} from "../../shared/memos"

// The PDF of a memo as people print it: its pages with the signatures, and
// once it is approved a last page that lists who signed or approved it. What is
// signed on paper has neither, because the paper itself says it. It is made in the
// browser each time. The file on the server never changes.

type Library = typeof import("@cantoo/pdf-lib")

const outcomes: Record<MemoOutcome, string | null> = {
  approved: null,
  returned: "Returned, not approved",
  taken_back: "Taken back, not approved",
  cancelled: "Cancelled",
}

/** What every page says until the memo is approved. */
export const warningFor = (version: MemoVersion): string | null =>
  version.outcome !== null
    ? outcomes[version.outcome]
    : isReadyForPaper(version)
      ? null
      : "Not approved yet"

/** Everyone approved it, and now they sign what is printed. */
export const isReadyForPaper = ({ kind, outcome, steps }: MemoVersion) =>
  kind === "paper" &&
  outcome === null &&
  steps.every(({ status }) => status === "signed")

export async function printMemo({
  memo,
  version,
  pdf,
  signatures,
  link,
}: {
  memo: MemoDetails
  version: MemoVersion
  pdf: Blob
  /** Pictures by the step they belong to, as data addresses. */
  signatures: Record<string, string>
  /** The address of the memo. */
  link: string
}): Promise<Blob> {
  // Only loaded once someone needs it.
  const library = await import("@cantoo/pdf-lib")
  const document = await open(library, await pdf.arrayBuffer())
  const font = await document.embedFont(library.StandardFonts.Helvetica)
  const bold = await document.embedFont(library.StandardFonts.HelveticaBold)
  const writer = { library, document, font, bold }
  const name = `${memo.number}, version ${version.version}`
  const warning = warningFor(version)
  const pages = document.getPages()

  for (const [index, page] of pages.entries()) {
    const { width, height } = turnUpright(library, page)
    for (const { id, box, answeredAt, status } of version.steps) {
      if (box?.page !== index + 1 || status !== "signed" || !answeredAt) {
        continue
      }
      const picture = signatures[id]
      if (!picture) throw new Error("A signature is missing")
      const area = {
        x: box.x * width,
        y: (1 - box.y - box.height) * height,
        width: box.width * width,
        height: box.height * height,
      }
      await sign(writer, page, area, picture, formatDay(answeredAt))
    }
    if (warning) {
      const size = 10
      page.drawText(warning, {
        x: (width - bold.widthOfTextAtSize(warning, size)) / 2,
        y: height - 24,
        size,
        font: bold,
        color: library.rgb(0.75, 0.1, 0.1),
      })
    }
    drawFooter(writer, page, name, link, width)
    page.pushOperators(library.popGraphicsState())
  }
  if (version.outcome === "approved" && version.kind !== "paper") {
    await addApprovals(writer, memo, version, name, link)
  }
  document.setTitle(name)
  const content = await document.save()
  return new Blob([content as Uint8Array<ArrayBuffer>], {
    type: "application/pdf",
  })
}

/** Such as "NZ-MEMO-2026-0001 version 2.pdf". */
export const printName = (
  { number }: MemoDetails,
  { version }: MemoVersion
): string =>
  `${numberWithVersion({ number, version }).replaceAll("/", "-").replace(",", "")}.pdf`

type Writer = {
  library: Library
  document: PDFDocument
  font: PDFFont
  bold: PDFFont
}
type Rectangle = { x: number; y: number; width: number; height: number }

/** Some files that anyone can open don't allow changes, such as printing. */
const open = ({ PDFDocument }: Library, content: ArrayBuffer) =>
  PDFDocument.load(content, { password: "", updateMetadata: false })

/**
 * Scanned pages are often stored on their side. After this, everything is
 * drawn as someone sees the page, from its lower left corner.
 */
function turnUpright(library: Library, page: PDFPage) {
  const { x, y, width, height } = page.getCropBox()
  const turn = ((page.getRotation().angle % 360) + 360) % 360
  const matrix = {
    0: [1, 0, 0, 1, x, y],
    90: [0, 1, -1, 0, x + width, y],
    180: [-1, 0, 0, -1, x + width, y + height],
    270: [0, -1, 1, 0, x, y + height],
  }[turn] ?? [1, 0, 0, 1, x, y]
  const [a, b, c, d, e, f] = matrix
  page.pushOperators(
    library.pushGraphicsState(),
    library.concatTransformationMatrix(a, b, c, d, e, f)
  )
  return turn % 180 === 0 ? { width, height } : { width: height, height: width }
}

const bytesOf = (address: string) =>
  Uint8Array.from(atob(address.split(",")[1]), (letter) => letter.charCodeAt(0))

/** The same as on the screen, in signature-mark.tsx. */
async function sign(
  { library, document, font }: Writer,
  page: PDFPage,
  { x, y, width, height }: Rectangle,
  picture: string,
  date: string
) {
  const image = await document.embedPng(bytesOf(picture))
  const dateHeight = height * dateShare
  const scale = Math.min(
    width / image.width,
    (height - dateHeight) / image.height
  )
  page.drawImage(image, {
    x: x + (width - image.width * scale) / 2,
    y: y + dateHeight,
    width: image.width * scale,
    height: image.height * scale,
  })
  const size = Math.min(dateHeight * 0.75, width * 0.12)
  page.drawText(date, {
    x: x + (width - font.widthOfTextAtSize(date, size)) / 2,
    y: y + dateHeight - size,
    size,
    font,
    color: library.rgb(0, 0, 0),
  })
}

const margin = 48

/** Printers leave out what is closer to the edge than about 5 mm. */
const footerHeight = 17

function drawFooter(
  { library, font }: Writer,
  page: PDFPage,
  name: string,
  link: string,
  width: number
) {
  const size = 7
  const color = library.rgb(0.35, 0.35, 0.35)
  const edge = 24
  page.drawText(name, { x: edge, y: footerHeight, size, font, color })
  page.drawText(link, {
    x: Math.max(edge, width - edge - font.widthOfTextAtSize(link, size)),
    y: footerHeight,
    size,
    font,
    color,
  })
}

/**
 * Writes one line. The letters that every PDF program knows don't include
 * Bangla, so the browser draws such words as a picture.
 */
async function write(
  { library, document, font, bold }: Writer,
  page: PDFPage,
  words: string,
  {
    x,
    y,
    size,
    isBold = false,
    isMuted = false,
    room,
  }: {
    x: number
    y: number
    size: number
    isBold?: boolean
    isMuted?: boolean
    room: number
  }
) {
  // Browsers put a narrow space into times, which the font doesn't have.
  const text = words.replace(/\s/g, " ")
  const face = isBold ? bold : font
  const gray = isMuted ? 0.35 : 0
  if (canEncode(face, text)) {
    const width = face.widthOfTextAtSize(text, size)
    page.drawText(text, {
      x,
      y,
      size: width > room ? (size * room) / width : size,
      font: face,
      color: library.rgb(gray, gray, gray),
    })
    return
  }
  const sharpness = 4
  const canvas = window.document.createElement("canvas")
  const context = canvas.getContext("2d")!
  const letters = `${isBold ? "bold " : ""}${size * sharpness}px sans-serif`
  context.font = letters
  canvas.width = Math.ceil(context.measureText(text).width) + sharpness
  canvas.height = Math.ceil(size * 1.8 * sharpness)
  // A canvas forgets everything when its size changes.
  context.font = letters
  context.fillStyle = isMuted ? "#595959" : "#000000"
  context.textBaseline = "alphabetic"
  const below = size * 0.6
  context.fillText(text, 0, canvas.height - below * sharpness)
  const image = await document.embedPng(canvas.toDataURL("image/png"))
  const scale = Math.min(1 / sharpness, room / image.width)
  page.drawImage(image, {
    x,
    y: y - below * scale * sharpness,
    width: image.width * scale,
    height: image.height * scale,
  })
}

function canEncode(font: PDFFont, text: string) {
  try {
    font.encodeText(text)
    return true
  } catch {
    return false
  }
}

/** Who was replaced, by the person who signed in their place. */
const replacements = (events: MemoEvent[], { version }: MemoVersion) =>
  new Map(
    events.flatMap((event) =>
      event.version === version && event.from && event.to
        ? [[event.to.code, event.from.fullName]]
        : []
    )
  )

/** The last page: everyone who signed or approved it, and when. */
async function addApprovals(
  writer: Writer,
  memo: MemoDetails,
  version: MemoVersion,
  name: string,
  link: string
) {
  const { library, document } = writer
  const [width, height] = library.PageSizes.A4
  const room = width - 2 * margin
  const rowHeight = 46
  let page = document.addPage([width, height])
  let y = height - margin - 18

  await write(writer, page, "Approvals", {
    x: margin,
    y,
    size: 18,
    isBold: true,
    room,
  })
  y -= 26
  await write(writer, page, version.subject, { x: margin, y, size: 12, room })
  y -= 18
  await write(writer, page, name, {
    x: margin,
    y,
    size: 10,
    isMuted: true,
    room,
  })
  drawFooter(writer, page, name, link, width)
  y -= 20

  const insteadOf = replacements(memo.events, version)
  for (const step of version.steps) {
    const { person, answeredAt, position } = step
    if (y - rowHeight < margin) {
      page = document.addPage([width, height])
      drawFooter(writer, page, name, link, width)
      y = height - margin
    }
    page.drawLine({
      start: { x: margin, y },
      end: { x: width - margin, y },
      thickness: 0.5,
      color: library.rgb(0.8, 0.8, 0.8),
    })
    const middle = margin + room * 0.55
    await write(writer, page, person.fullName, {
      x: margin,
      y: y - 18,
      size: 11,
      isBold: true,
      room: room * 0.52,
    })
    const replaced = insteadOf.get(person.code)
    await write(
      writer,
      page,
      replaced ? `${person.code}, instead of ${replaced}` : person.code,
      { x: margin, y: y - 33, size: 9, isMuted: true, room: room * 0.52 }
    )
    await write(writer, page, signerWords(step), {
      x: middle,
      y: y - 18,
      size: 11,
      room: room * 0.45,
    })
    await write(
      writer,
      page,
      answeredAt
        ? `${version.kind === "sign" ? "Signed" : position === 0 ? "Published" : "Approved"} ${formatMoment(answeredAt)}`
        : "",
      { x: middle, y: y - 33, size: 9, isMuted: true, room: room * 0.45 }
    )
    y -= rowHeight
  }
}
