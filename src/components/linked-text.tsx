/** A text that someone wrote, where web addresses can be opened. */
export function LinkedText({ text }: { text: string }) {
  // Every second part is an address, without the punctuation after it.
  const parts = text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/)

  return (
    <p className="break-words whitespace-pre-line">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {part}
          </a>
        ) : (
          part
        )
      )}
    </p>
  )
}
