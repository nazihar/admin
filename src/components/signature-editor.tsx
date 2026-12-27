import { useEffect, useRef, useState, type PointerEvent } from "react"

import { FormField } from "@/components/form-field"
import { MovableBox } from "@/components/movable-box"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useObjectUrl } from "@/hooks/use-object-url"
import {
  drawLines,
  inkOfLines,
  padSize,
  readSignaturePhoto,
  type Ink,
  type Line,
} from "@/lib/signature"

/** Draws a signature or takes it from a photo. Empty until there is one. */
export function SignatureEditor({
  onChange,
  problem,
}: {
  onChange: (ink: Ink | null) => void
  problem?: string | null
}) {
  return (
    <Tabs
      defaultValue="draw"
      // Only what is on the screen counts.
      onValueChange={() => onChange(null)}
    >
      <TabsList className="w-full">
        <TabsTrigger value="draw">Draw</TabsTrigger>
        <TabsTrigger value="photo">Use a photo</TabsTrigger>
      </TabsList>
      <TabsContent value="draw">
        <SignaturePad onChange={onChange} problem={problem} />
      </TabsContent>
      <TabsContent value="photo">
        <SignaturePhoto onChange={onChange} problem={problem} />
      </TabsContent>
    </Tabs>
  )
}

type PartProps = Parameters<typeof SignatureEditor>[0]

function SignaturePad({ onChange, problem }: PartProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const lines = useRef<Line[]>([])
  const isDrawing = useRef(false)
  const [isEmpty, setIsEmpty] = useState(true)

  function draw(event: PointerEvent<HTMLCanvasElement>, isStart: boolean) {
    const { left, top, width, height } =
      event.currentTarget.getBoundingClientRect()
    // A fast hand moves further than the screen notices one by one.
    const between = isStart ? [] : event.nativeEvent.getCoalescedEvents()
    const spots = (between.length > 0 ? between : [event.nativeEvent]).map(
      ({ clientX, clientY }) => ({
        x: (clientX - left) / width,
        y: (clientY - top) / height,
      })
    )
    if (isStart) lines.current.push(spots)
    else lines.current.at(-1)!.push(...spots)
    drawLines(event.currentTarget, lines.current)
  }

  function finish() {
    if (!isDrawing.current) return
    isDrawing.current = false
    onChange(inkOfLines(lines.current))
  }

  function clear() {
    lines.current = []
    if (canvas.current) drawLines(canvas.current, [])
    setIsEmpty(true)
    onChange(null)
  }

  return (
    <FormField
      id="signature"
      label="Your signature"
      help="Sign with your finger or the mouse. The empty space around it is cut off."
      problem={problem}
    >
      <canvas
        ref={canvas}
        id="signature"
        aria-label="Sign here"
        data-base-ui-swipe-ignore
        width={padSize.width}
        height={padSize.height}
        className="aspect-2/1 w-full cursor-crosshair touch-none rounded-lg border bg-white"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          isDrawing.current = true
          setIsEmpty(false)
          draw(event, true)
        }}
        onPointerMove={(event) => isDrawing.current && draw(event, false)}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      <Button
        type="button"
        variant="outline"
        disabled={isEmpty}
        onClick={clear}
      >
        Start again
      </Button>
    </FormField>
  )
}

type PhotoProblem = "unreadable" | "empty"
const photoProblems: Record<PhotoProblem, string> = {
  unreadable: "This picture can't be opened. Choose a JPG, PNG or WebP file.",
  empty: "There is no signature on this photo. Take another one.",
}

function SignaturePhoto({ onChange, problem }: PartProps) {
  const [ink, setInk] = useState<Ink | null>(null)
  const [photoProblem, setPhotoProblem] = useState<PhotoProblem | null>(null)
  const latest = useRef(0)

  function change(next: Ink | null) {
    setInk(next)
    onChange(next)
  }

  async function choose(file: File | undefined) {
    const turn = ++latest.current
    setPhotoProblem(null)
    change(null)
    if (!file) return
    try {
      const found = await readSignaturePhoto(file)
      if (turn !== latest.current) return
      change(found)
      if (!found) setPhotoProblem("empty")
    } catch {
      if (turn === latest.current) setPhotoProblem("unreadable")
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FormField
        id="photo"
        label="Photo of your signature"
        help="Sign on white paper with a dark pen, and take the photo in good light. The paper is removed."
        problem={photoProblem ? photoProblems[photoProblem] : problem}
      >
        <Input
          id="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </FormField>
      {ink && <CropField ink={ink} onChange={change} />}
    </div>
  )
}

function CropField({
  ink,
  onChange,
}: {
  ink: Ink
  onChange: (ink: Ink) => void
}) {
  const { canvas, area } = ink
  const [picture, setPicture] = useState<Blob>()
  const address = useObjectUrl(picture)

  useEffect(() => {
    let isWanted = true
    canvas.toBlob((blob) => {
      if (isWanted && blob) setPicture(blob)
    })
    return () => {
      isWanted = false
    }
  }, [canvas])

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Only what is in the frame is used. Drag its corners to change it.
      </p>
      {address && (
        // Room for the corners at the edges.
        <div className="p-1.5">
          <div className="relative bg-white outline outline-border">
            <img
              src={address}
              alt="Your signature without the paper"
              className="w-full"
            />
            <MovableBox
              area={area}
              onChange={(next) => onChange({ canvas, area: next })}
              smallest={{ width: 0.05, height: 0.05 }}
              label="Frame around your signature"
              hasAllCorners
            />
          </div>
        </div>
      )}
    </div>
  )
}
