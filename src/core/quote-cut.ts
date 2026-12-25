/**
 * A quote that goes over pages is one box, so the line at its side would run on through the bottom margin, the gap between two sheets and the
 * header of the next one. Like Word, the line stands only beside the text: on each sheet from where the quote (or the text of the sheet) starts
 * to where its last line there ends. On the screen the rest of the quote is clipped off (pagination-plugin.ts); a printed header or footer makes
 * the sheets in the print copy, where the line is drawn again sheet by sheet (print-copy.ts).
 */

/** The part of a quote on one sheet. `from` and `to` are measured from the top of the text area of the first page, without zoom. */
export interface QuotePart {
  page: number
  from: number
  to: number
}

/** The part of `quote` on each sheet it stands on; nothing for a quote that stands on one sheet. `originY` is the top of the text area of page 1 (client px). */
export function quoteParts(quote: HTMLElement, originY: number, scale: number, pitch: number, contentHeight: number): QuotePart[] {
  const rect = quote.getBoundingClientRect()
  const top = (rect.top - originY) / scale
  const bottom = (rect.bottom - originY) / scale
  const first = Math.max(0, Math.floor((top + 0.5) / pitch))
  const last = Math.max(first, Math.floor((bottom - 0.5) / pitch))
  if (first === last) return []
  const parts: QuotePart[] = []
  for (let page = first; page <= last; page++) {
    // the spacer that opens the next page starts where the last line of this one ends
    const spacer = page < last ? quote.querySelector(`.ddt-pagebreak[data-ddt-page="${page + 1}"]`) : null
    const textEnd = spacer ? (spacer.getBoundingClientRect().top - originY) / scale : Infinity
    const from = Math.max(top, page * pitch)
    parts.push({ page, from, to: Math.max(from, Math.min(bottom, textEnd, page * pitch + contentHeight)) })
  }
  return parts
}
