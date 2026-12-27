import { formatDay } from "@/lib/format"
import { dateShare, type MemoBox } from "../../shared/memos"

/** A signature on a page, with only the date under it, as it is printed. */
export function SignatureMark({
  box: { x, y, width, height },
  image,
  name,
  signedAt,
}: {
  box: MemoBox
  /** Empty while it loads. */
  image: string | undefined
  name: string
  signedAt: string
}) {
  return (
    <div
      className="@container-[size] pointer-events-none absolute flex flex-col items-center text-black"
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: `${width * 100}%`,
        height: `${height * 100}%`,
      }}
    >
      {image && (
        <img
          src={image}
          alt={`Signature of ${name}`}
          className="min-h-0 w-full flex-1 object-contain object-bottom"
        />
      )}
      <span
        className="mt-auto text-center leading-none whitespace-nowrap"
        style={{
          height: `${dateShare * 100}%`,
          fontSize: `min(${dateShare * 75}cqh, 12cqw)`,
          paddingTop: `${dateShare * 12}cqh`,
        }}
      >
        {formatDay(signedAt)}
      </span>
    </div>
  )
}
