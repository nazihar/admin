import { photoSide } from "../../shared/photos"

/**
 * Makes a small square from the middle of a picture. Drawing it again also
 * leaves out what a phone hides in a picture, such as the place it was taken.
 */
export async function makePhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file)
  try {
    const side = Math.min(picture.width, picture.height)
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = photoSide
    const context = canvas.getContext("2d")
    if (!context) throw new Error("This browser can't draw pictures")

    context.fillStyle = "white"
    context.fillRect(0, 0, photoSide, photoSide)
    context.imageSmoothingQuality = "high"
    context.drawImage(
      picture,
      (picture.width - side) / 2,
      (picture.height - side) / 2,
      side,
      side,
      0,
      0,
      photoSide,
      photoSide
    )
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (photo) =>
          photo ? resolve(photo) : reject(new Error("No picture was made")),
        "image/jpeg",
        0.85
      )
    )
  } finally {
    picture.close()
  }
}
