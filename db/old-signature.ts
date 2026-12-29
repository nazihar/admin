import sharp from "sharp"

import { findInk, removePaper } from "../src/lib/ink"
import { largestSignature } from "../shared/memos"

/** As src/lib/signature.ts does in the browser. */
const longestPhoto = 1600
const largest = { width: 800, height: 400 }

/**
 * The old app also kept photos and large pictures. This leaves only the ink, as
 * a PNG that you can see through. Null if there is none.
 */
export async function inkOfPicture(
  picture: Uint8Array
): Promise<Uint8Array | null> {
  const { data, info } = await sharp(picture)
    .rotate()
    .resize(longestPhoto, longestPhoto, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "white" })
    .toColorspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const points = new Uint8ClampedArray(data)
  removePaper({ data: points, width, height })
  const ink = findInk({ data: points, width, height })
  if (!ink) return null

  const left = Math.floor(ink.x * width)
  const top = Math.floor(ink.y * height)
  const part = {
    left,
    top,
    width: Math.min(width - left, Math.ceil(ink.width * width)),
    height: Math.min(height - top, Math.ceil(ink.height * height)),
  }
  const raw = { width, height, channels: 4 } as const
  for (let scale = 1; ; scale *= 0.75) {
    const png = await sharp(points, { raw })
      .extract(part)
      .resize(
        Math.max(1, Math.round(largest.width * scale)),
        Math.max(1, Math.round(largest.height * scale)),
        { fit: "inside", withoutEnlargement: true }
      )
      .png()
      .toBuffer()
    if (png.length <= largestSignature) return Uint8Array.from(png)
  }
}
