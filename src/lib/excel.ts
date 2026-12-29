import type { ImportColumn } from "./import-file"

// Both libraries are loaded only when someone uses Excel. They work without
// extra browser workers, which our security rules would block.

export async function readExcel(file: File) {
  const { readSheet } = await import("read-excel-file/universal-single-thread")
  return readSheet(file)
}

type Sheet = {
  sheet: string
  widths: number[]
  /** The first row is the header. */
  rows: (string | number)[][]
}

/** Words are saved as text, so Excel never runs them as a formula. */
export async function makeExcel(sheets: Sheet[]): Promise<Blob> {
  const { default: write } =
    await import("write-excel-file/universal-single-thread")
  return write(
    sheets.map(({ sheet, widths, rows }) => ({
      sheet,
      stickyRowsCount: 1,
      columns: widths.map((width) => ({ width })),
      data: rows.map((row, index) =>
        row.map((value) => ({
          ...(typeof value === "number"
            ? { value, type: Number }
            : { value, type: String }),
          ...(index === 0 ? { fontWeight: "bold" as const } : {}),
        }))
      ),
    }))
  ).toBlob()
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  // On a phone's home screen the browser takes a moment to fetch it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** An empty sheet with the columns, and one that explains them. */
export async function downloadTemplate(
  sheet: string,
  columns: ImportColumn[],
  name: string
) {
  const headers = columns.map(({ header }) => header)
  const blob = await makeExcel([
    {
      sheet,
      widths: headers.map((header) => Math.max(18, header.length + 2)),
      rows: [headers],
    },
    {
      sheet: "How to fill it in",
      widths: [24, 12, 70],
      rows: [
        ["Column", "Needed", "What to write"],
        ...columns.map(({ header, required, help }) => [
          header,
          required ? "Yes" : "Optional",
          help,
        ]),
      ],
    },
  ])
  download(blob, name)
}
