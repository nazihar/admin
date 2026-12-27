import { findInk, removePaper } from "@/lib/ink"
import { largestSignature, type Area, type Spot } from "../../shared/memos"

// Pictures of signatures are made here in the browser. The photo itself is
// never sent, only the ink that is left of it.

const longestPhoto = 1600
/** Sharp enough for print, where a signature is about 5 cm wide. */
const largest = { width: 800, height: 400 }

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("This browser can't draw pictures")
  context.imageSmoothingQuality = "high"
  return { canvas, context }
}

/** Only the ink, and the part of the picture where it is. */
export type Ink = { canvas: HTMLCanvasElement; area: Area }

const inkOf = (canvas: HTMLCanvasElement, picture: ImageData): Ink | null => {
  const area = findInk(picture)
  return area && { canvas, area }
}

/** Empty if there is no signature on the photo. Throws if it can't open it. */
export async function readSignaturePhoto(file: File): Promise<Ink | null> {
  const photo = await createImageBitmap(file)
  try {
    const scale = Math.min(
      1,
      longestPhoto / Math.max(photo.width, photo.height)
    )
    const { canvas, context } = canvasOf(
      photo.width * scale,
      photo.height * scale
    )
    // A picture that you can see through already gets paper behind it.
    context.fillStyle = "white"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(photo, 0, 0, canvas.width, canvas.height)
    const picture = context.getImageData(0, 0, canvas.width, canvas.height)
    removePaper(picture)
    context.putImageData(picture, 0, 0)
    return inkOf(canvas, picture)
  } finally {
    photo.close()
  }
}

export type Line = Spot[]

/** The signature pad is twice as wide as high. */
export const padSize = { width: 1000, height: 500 }

export function drawLines(canvas: HTMLCanvasElement, lines: Line[]) {
  const context = canvas.getContext("2d")
  if (!context) return
  const { width, height } = canvas
  context.clearRect(0, 0, width, height)
  context.lineWidth = width / 160
  context.lineCap = context.lineJoin = "round"
  context.strokeStyle = context.fillStyle = "#1e2a5a"
  for (const line of lines) {
    const points = line.map(({ x, y }) => ({ x: x * width, y: y * height }))
    const [first] = points
    context.beginPath()
    context.moveTo(first.x, first.y)
    // Through the middle between two points, so that there are no corners.
    points.forEach((point, index) => {
      const next = points[index + 1] ?? point
      context.quadraticCurveTo(
        point.x,
        point.y,
        (point.x + next.x) / 2,
        (point.y + next.y) / 2
      )
    })
    context.stroke()
  }
}

/** Empty as long as nothing is drawn. */
export function inkOfLines(lines: Line[]): Ink | null {
  if (lines.length === 0) return null
  const { canvas, context } = canvasOf(padSize.width, padSize.height)
  drawLines(canvas, lines)
  return inkOf(canvas, context.getImageData(0, 0, canvas.width, canvas.height))
}

/** The part that people chose, as the picture to save. */
export async function cutSignature({ canvas, area }: Ink): Promise<Blob> {
  const width = area.width * canvas.width
  const height = area.height * canvas.height
  let scale = Math.min(1, largest.width / width, largest.height / height)
  for (;;) {
    const { canvas: cut, context } = canvasOf(width * scale, height * scale)
    context.drawImage(
      canvas,
      area.x * canvas.width,
      area.y * canvas.height,
      width,
      height,
      0,
      0,
      cut.width,
      cut.height
    )
    const picture = await new Promise<Blob | null>((resolve) =>
      cut.toBlob(resolve, "image/png")
    )
    if (!picture) throw new Error("No picture was made")
    if (picture.size <= largestSignature) return picture
    scale *= 0.75
  }
}
