import { pageSizeMm, type PageLayout } from '../spec/index.js'

/**
 * `printOnly` (default on): when the page is printed, only the editor's pages come out. A root marked `data-ddt-print-only` keeps
 * itself and the elements that contain it; everything else on the host page (header, side panels, the toolbar, other widgets) is
 * not printed. The elements that contain the editor lose their own padding, border, size limits and clipping, so the pages start at
 * the top-left corner of the paper and break exactly where they do on screen. Needs `:has()` (Chrome 105, Safari 15.4, Firefox 121);
 * a browser without it ignores the rules and prints the whole page like before.
 */
export const PRINT_ONLY_CSS = `@media print{
html:has([data-ddt-print-only]),html:has([data-ddt-print-only]) body{margin:0!important;padding:0!important;border:0!important;background:none!important;height:auto!important;min-height:0!important;overflow:visible!important}
html:has([data-ddt-print-only]) body :not(:has([data-ddt-print-only])):not([data-ddt-print-only]):not([data-ddt-print-only] *){display:none!important}
html:has([data-ddt-print-only]) body :has([data-ddt-print-only]){display:block!important;position:static!important;float:none!important;width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important;overflow:visible!important;transform:none!important;contain:none!important}
}`

export const BASE_CSS = `
.ddt-root{position:relative;box-sizing:border-box;background:#f3f6fb;padding:24px 0;overflow:auto;display:flex}
.ddt-root *,.ddt-root *::before,.ddt-root *::after{box-sizing:border-box}
.ddt-paper{position:relative;flex:none;margin:0 auto}
.ddt-pagecard{position:absolute;left:0;right:0;background:#fff;box-shadow:0 10px 28px rgba(15,23,42,.14)}
.ddt-host{position:relative;z-index:1}
.ddt-host .ProseMirror{outline:none;color:#111;background:transparent;font-family:'TH Sarabun New','THSarabunNew','Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif;font-size:16pt;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;font-variant-ligatures:none;-webkit-font-smoothing:antialiased}
.ddt-host .ProseMirror p,.ddt-host .ProseMirror h1,.ddt-host .ProseMirror h2,.ddt-host .ProseMirror h3,.ddt-host .ProseMirror h4,.ddt-host .ProseMirror h5,.ddt-host .ProseMirror h6,.ddt-host .ProseMirror li{margin:0}
.ddt-host .ProseMirror p{min-height:1em}
/* shrinkIndent: an indent larger than the text area is drawn no further than --ddt-imax (set on .ProseMirror from the page layout, mm from the left
   margin). The stored values arrive as --ddt-il (left) and --ddt-if (first line); the first line keeps its distance to the other lines where it fits,
   like clampParagraphIndent in src/spec. The inline margin-left / text-indent stay as the plain stored values (copy, paste and HTML export read them). */
.ddt-host .ProseMirror :is(p,h1,h2,h3,h4,h5,h6)[style*="--ddt-i"]{--ddt-l:min(var(--ddt-il,0mm),var(--ddt-imax,100000mm));margin-left:var(--ddt-l)!important;text-indent:calc(min(max(var(--ddt-l) + var(--ddt-if,0mm),0mm),var(--ddt-imax,100000mm)) - var(--ddt-l))!important}
.ddt-host .ProseMirror p+p{margin-top:0}
.ddt-host .ProseMirror h1{font-size:var(--ddt-h1-size,1.6em);font-weight:700}
.ddt-host .ProseMirror h2{font-size:var(--ddt-h2-size,1.35em);font-weight:700}
.ddt-host .ProseMirror h3{font-size:var(--ddt-h3-size,1.15em);font-weight:700}
.ddt-host .ProseMirror h4{font-size:var(--ddt-h4-size,1.1em);font-weight:700}
.ddt-host .ProseMirror h5{font-size:var(--ddt-h5-size,1.05em);font-weight:700}
.ddt-host .ProseMirror h6{font-size:var(--ddt-h6-size,1em);font-weight:700}
.ddt-host .ProseMirror ul,.ddt-host .ProseMirror ol{margin:0;padding-left:1.6em}
.ddt-host .ProseMirror table{border-collapse:collapse;width:100%;table-layout:fixed}
/* Tiptap gives every column a 25px min-width and every table the sum of them as an inline min-width, so a table of many columns
   inside a narrow cell was wider than the cell and ran over the cell beside it. Like Word, a table now shrinks to the width it is given
   (the page, or the cell it stands in); set --ddt-table-min-width to a length (for example 500px) to keep a floor under the whole table. */
.ddt-host .ProseMirror table{min-width:var(--ddt-table-min-width,0)!important;max-width:100%}
.ddt-host .ProseMirror col{min-width:0!important}
.ddt-host .ProseMirror td,.ddt-host .ProseMirror th{border:1px solid #444;padding:2px 6px;vertical-align:top}
.ddt-host .ProseMirror th{font-weight:700;background:#f3f4f6}
/* Selected cells are tinted with the cell's own background image, layered over its background colour. The cell must not be positioned
   (no overlay): a positioned cell is painted above the collapsed borders of the table, with its background under them, and the lines vanish. */
.ddt-host .ProseMirror .selectedCell{--ddt-sel:var(--ddt-cell-selection,color-mix(in srgb,Highlight 30%,transparent));background-image:linear-gradient(var(--ddt-sel),var(--ddt-sel))}
.ddt-host .ProseMirror blockquote{margin:0;padding-left:12px;border-left:3px solid #bbb}
.ddt-host .ProseMirror [data-unknown-type]{display:inline-block;padding:0 4px;border:1px dashed #999;border-radius:3px;color:#666;font-size:.7em}
.ddt-root[data-ddt-tall-line="clip"] .ddt-host .ProseMirror span[data-ddt-big]{line-height:min(calc(var(--ddt-lh,1.3)*1em),var(--ddt-line-max,100000px))}
.ddt-host .ProseMirror[data-ddt-own-caret]{caret-color:transparent}
.ddt-own-caret{position:absolute;width:var(--ddt-caret-width,1px);pointer-events:none;animation:ddt-caret-blink 1.06s step-end infinite}
@keyframes ddt-caret-blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.ddt-own-caret{animation:none}}
.ddt-pagebreak{display:block;margin:0;padding:0;border:0;pointer-events:none;user-select:none;-webkit-user-select:none}
.ddt-pb-line{white-space:normal}
.ddt-pb-line[data-ddt-gap]{display:inline-block;width:100%;vertical-align:top}
.ddt-pb-line[data-ddt-gap]>*{display:block;width:auto}
.ddt-pb-fill{display:inline-block;width:100%;vertical-align:top}
tr.ddt-pagebreak,tr.ddt-pagebreak>td{display:table-row;border:0;padding:0;background:transparent}
/* The header rows of a table that repeats them, drawn again at the top of a page (a copy: nothing in it can be clicked or selected).
   Look: --ddt-repeat-header-tint (a colour laid over the cells) and --ddt-repeat-header-opacity (1 = the same as the real header). */
.ddt-host .ProseMirror tr.ddt-repeat-head{pointer-events:none;user-select:none;-webkit-user-select:none;opacity:var(--ddt-repeat-header-opacity,1)}
.ddt-host .ProseMirror tr.ddt-repeat-head>:is(td,th){background-image:linear-gradient(var(--ddt-repeat-header-tint,transparent),var(--ddt-repeat-header-tint,transparent))}
/* The strip under a page break inside a row cut over pages, where the header rows of its table are drawn again (a copy: it stands over the
   strip from the page top). Block in a cell between its paragraphs, inline-block (a whole line) inside a paragraph. */
.ddt-rh-gap{display:block;position:relative;margin:0;padding:0;border:0;pointer-events:none;user-select:none;-webkit-user-select:none}
.ddt-rh-float{position:absolute;z-index:1;margin:0;padding:0;background:var(--ddt-page-bg,#fff);pointer-events:none;user-select:none;-webkit-user-select:none}
.ddt-host .ProseMirror .ddt-rh-float table{margin:0;width:100%;border-collapse:collapse;table-layout:fixed}
.ddt-pagenum{position:absolute;left:0;text-align:right;color:#333;font:10pt/16px system-ui,sans-serif;pointer-events:none;user-select:none}
@media print{
.ddt-root{background:none;padding:0;overflow:visible;display:block}
.ddt-paper{width:auto!important;height:auto!important;background:none!important;margin:0}
.ddt-host .ProseMirror{padding:0!important;min-height:0!important}
.ddt-pagebreak,.ddt-pb-fill{display:block!important;width:auto!important;height:0!important;break-after:page;page-break-after:always}
.ddt-pb-line[data-ddt-gap]{display:inline!important;width:auto!important}
tr.ddt-pagebreak,tr.ddt-pagebreak>td{height:0!important}
.ddt-host .ProseMirror .selectedCell{background-image:none}
.ddt-cards,.ddt-pagenum,.ddt-rowcuts,.ddt-own-caret{display:none}
.ddt-host .ProseMirror table{-webkit-mask-image:none!important;mask-image:none!important}
.ddt-host .ProseMirror [data-ddt-clip]{clip-path:none!important}
/* A table with a row split over pages: collapsed borders are not closed where the row is cut, separate ones repeated on each part are.
   Every cell draws its right and bottom line, so the lines stay single; the split row also draws its top. The 1px off the width and
   off the first cell's padding give every cell the same text width as with collapsed borders on screen, so the lines wrap alike.
   Child selectors: a table nested in a cell keeps its own borders. */
/* The rows of a group tied by merged cells are kept at their height on screen (it holds the page gaps); the printer makes its own pages. */
.ddt-host .ProseMirror tr[data-ddt-pin]{height:auto!important}
.ddt-host .ProseMirror tr[data-ddt-pin] .ddt-pagebreak{display:none!important}
.ddt-host .ProseMirror table[data-ddt-split]{border-collapse:separate;border-spacing:0;width:calc(100% - 1px)}
.ddt-host .ProseMirror table[data-ddt-split]>tbody>tr>:is(td,th){border-width:0 1px 1px 0;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.ddt-host .ProseMirror table[data-ddt-split]>tbody>tr>:first-child{border-left-width:1px;padding-left:5px}
.ddt-host .ProseMirror table[data-ddt-split]>tbody>tr:is(:first-child,[data-ddt-split-row])>*{border-top-width:1px}
.ddt-host .ProseMirror table[data-ddt-split]>tbody>tr:not([data-ddt-split-row]):has(+tr[data-ddt-split-row])>*{border-bottom-width:0}
}
${PRINT_ONLY_CSS}
`

let injected = false
export function ensureBaseStyles(doc: Document): void {
  if (injected && doc.querySelector('style[data-ddt-base]')) return
  if (doc.querySelector('style[data-ddt-base]')) {
    injected = true
    return
  }
  const style = doc.createElement('style')
  style.setAttribute('data-ddt-base', '')
  style.textContent = BASE_CSS
  doc.head.appendChild(style)
  injected = true
}

/**
 * The print rules of one editor, in two parts that go into two `<style>` elements. `named` is the editor's own `@page` (CSS named pages):
 * several editors on one web page then each print with their own margins and start on a new sheet. `fallback` is the unnamed `@page`
 * for a browser without named pages (the last editor's wins) and for `printOnly: false`.
 * Every `fallback` must stand before every `named` rule in the document: Chromium applies `@page` rules in order, an unnamed rule that
 * comes later would override a named one. A host undoes the named page and the new sheet with `.ddt-root{page:auto!important;break-before:auto!important}`.
 *
 * `ownTotal` is given when the web page holds more than one such editor: `counter(page)` / `counter(pages)` count the whole print job,
 * so the named page then counts its own sheets and prints the editor's page count. An editor that is alone leaves it to the browser.
 */
export function printPageRules(layout: PageLayout, pageNumbers: boolean, id: string, ownTotal?: number): { fallback: string; named: string } {
  const m = layout.marginsMm
  const { width, height } = pageSizeMm(layout)
  // Both lengths written out: it covers every size and landscape with one form, and custom sizes have no name.
  const sheet = `size:${width}mm ${height}mm;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;`
  // Page numbers are printed by the browser into the bottom right corner of the margin ("n / N"); a browser without
  // support for page margin boxes ignores the rule and prints the page without a number.
  const box = (content: string): string => `@bottom-right{content:${content};font:10pt system-ui,sans-serif;color:#333;vertical-align:top;padding-top:2mm}`
  const numbers = pageNumbers ? box('counter(page) " / " counter(pages)') : ''
  const own = pageNumbers && ownTotal !== undefined ? `counter-increment:${id}-page;${box(`counter(${id}-page) " / ${ownTotal}"`)}` : numbers
  return {
    fallback: `@media print{@page{${sheet}${numbers}}}`,
    // A named page also gets what the unnamed rules say, so an editor without numbers has to take them out again.
    // Only with `printOnly`: a host that prints its whole web page keeps one flow, without a forced sheet before the editor.
    named: `@media print{@page ${id}{${sheet}${own || '@bottom-right{content:none}'}}[data-ddt-id="${id}"][data-ddt-print-only]{page:${id};break-before:page}}`,
  }
}
