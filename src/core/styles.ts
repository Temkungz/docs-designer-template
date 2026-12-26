import { pageSizeMm, type PageLayout } from '../spec/index.js'

/**
 * A page number sits this far above the bottom edge of the sheet (mm, the default) and its line is this tall (px): on screen and in print.
 * 15 mm (0.27.0; 10 mm before): Safari Technology Preview with "Print headers and footers" on keeps about 13 mm at the foot of the text area
 * for its own footer, and a box that stands below the text area is moved to the next sheet, so the number has to stand above that line.
 * A page changes it with the CSS variable `--ddt-page-number-bottom` (a length: mm, cm, in, pt, px or pc) on the editor or an element around it.
 */
export const PAGE_NUMBER_BOTTOM_MM = 15
export const PAGE_NUMBER_BOTTOM_VAR = '--ddt-page-number-bottom'
/**
 * The least distance (mm) at which Safari and Firefox print the number: a box that stands lower than the foot that Safari Technology Preview keeps
 * for its own footer (13.2 mm measured, "Print headers and footers" on) is moved to the next sheet. A smaller `--ddt-page-number-bottom` is raised to
 * this when the number is drawn into the document for those browsers (and the developer is told once); the page breaks use it too, so every browser
 * breaks the pages in the same place.
 */
export const PRINT_NUMBER_MIN_BOTTOM_MM = 14
export const PAGE_NUMBER_LINE_PX = 16
/**
 * A browser without page margin boxes (Safari, Firefox) prints the number as a box in the document, and Safari moves a box that stands
 * below the text area of the sheet to the next sheet (a number that stood 10 mm above the bottom edge, in a 25.4 mm margin, landed on the
 * next sheet and made a 7th sheet). So for that browser the bottom margin of `@page` is no larger than this (mm), which keeps the box inside
 * the text area; the lines still break where the editor breaks them, because every page ends at a break of its own.
 */
export const PRINT_NUMBER_BOTTOM_MARGIN_MM = 5
/**
 * The top and bottom margins of `@page` while a header or footer is printed (0.32.0), in mm: small, so that both stand inside the page area (a browser clips
 * what is drawn in the margin of `@page`, and prints its own header and footer in a large one). Safari draws its own header and footer into these
 * margins, outside the paper, so they neither overlap ours nor take room (measured in Safari 27.0.1). The margin of the layout is made by the editor (print-copy.ts).
 */
export const PRINT_SHEET_MARGIN_MM = 5
/** The margins of `@page` while a header or footer is printed (see `printPageRules`): both in mm. */
export interface PrintSheetMargins {
  topMm: number
  bottomMm: number
}

const MM_PER_UNIT: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96 }
/** The value of `--ddt-page-number-bottom` in mm: a plain length (a number with mm, cm, in, pt, px or pc; 0 needs no unit), else `undefined`. */
export function lengthToMm(text: string): number | undefined {
  const m = /^\s*(\d*\.?\d+)\s*(mm|cm|in|pt|pc|px)?\s*$/i.exec(text)
  if (!m) return undefined
  const n = Number(m[1])
  if (!m[2]) return n === 0 ? 0 : undefined
  return n * MM_PER_UNIT[m[2].toLowerCase()]!
}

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
/* The paper does not take the text styles of the web page around the editor: a page that centres its text centred the paper and the PDF, while the toolbar
   showed "left". First the styles the paper would inherit; then the rules a page writes for elements (p, h1, td, ul, strong, span, div or *). The second rule
   weighs as much as two element selectors (:where() adds nothing), so it wins over "p{...}" and "*{...}" of the page wherever they stand and loses to any rule
   with a class: a host styles its paper on purpose with rules like .ddt-host .ProseMirror{...} and .ddt-host .ProseMirror h1{...}. */
.ddt-paper{text-align:start;text-align-last:auto;text-indent:0;text-transform:none;text-shadow:none;letter-spacing:normal;word-spacing:normal;word-break:normal;line-break:auto;-webkit-hyphens:manual;hyphens:manual;white-space:normal;line-height:normal;font-style:normal;font-variant:normal;font-weight:400;font-stretch:normal;font-feature-settings:normal}
html :where(.ddt-paper,.ddt-host .ProseMirror,.ddt-hf-box,.ddt-hf-live) :is(div,p,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote,table,colgroup,col,thead,tbody,tfoot,tr,td,th,span,strong,em,b,i,u,s,code,a,br){font-family:revert;font-size:revert;font-style:revert;font-variant:revert;font-weight:revert;font-stretch:revert;font-feature-settings:revert;line-height:revert;color:revert;letter-spacing:revert;word-spacing:revert;text-align:revert;text-align-last:revert;text-indent:revert;text-transform:revert;text-shadow:revert;white-space:revert;word-break:revert;hyphens:revert;list-style:revert;text-decoration:revert}
.ddt-pagecard{position:absolute;left:0;right:0;background:#fff;box-shadow:0 10px 28px rgba(15,23,42,.14)}
.ddt-host{position:relative;z-index:1}
/* The header and the footer of the pages (src/core/header-footer-view.ts): drawn read only between the white sheets and the text. Look: --ddt-hf-font-family,
   --ddt-hf-font-size (10pt), --ddt-hf-line-height (1.3), --ddt-hf-color (#333). Not printed yet (0.32.0). */
.ddt-hf-layer{z-index:0}
.ddt-hf-box{overflow:hidden;font-family:var(--ddt-hf-font-family,'TH Sarabun New','THSarabunNew','Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif);font-size:var(--ddt-hf-font-size,10pt);line-height:var(--ddt-hf-line-height,1.3);color:var(--ddt-hf-color,#333);white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;user-select:none;-webkit-user-select:none}
.ddt-hf-box p{margin:0;min-height:1em}
.ddt-hf-box.ddt-footer{display:flex;flex-direction:column;justify-content:flex-end}
/* Editing a header and a footer (src/core/header-footer-edit.ts): they open together, like a mode. The text of the pages is dimmed (--ddt-hf-body-dim, 0.4), the layer
   comes above it, a small editor stands in the header and one in the footer of the page that was opened, and every page shows a line and a tab at the edge of the
   header and of the footer. The line runs from one edge of the paper to the other: its colour is --ddt-hf-rule, its style --ddt-hf-rule-style (dashed) and its
   width --ddt-hf-rule-width (1px); the tab has --ddt-hf-tag-bg and --ddt-hf-tag-color. */
.ddt-hf-editing .ddt-hf-layer{z-index:3}
.ddt-hf-editing .ddt-host .ProseMirror{opacity:var(--ddt-hf-body-dim,.4)}
.ddt-hf-marks{position:absolute;left:0;top:0;width:100%;height:0;z-index:1;pointer-events:none}
.ddt-hf-live{position:absolute;z-index:2;pointer-events:auto;font-family:var(--ddt-hf-font-family,'TH Sarabun New','THSarabunNew','Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif);font-size:var(--ddt-hf-font-size,10pt);line-height:var(--ddt-hf-line-height,1.3);color:var(--ddt-hf-color,#333);white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word}
.ddt-hf-live .ProseMirror{outline:none;min-height:1em;cursor:text}
.ddt-hf-live .ProseMirror p{margin:0;min-height:1em}
.ddt-hf-live .ddt-hf-field{background:var(--ddt-hf-field-bg,rgba(37,99,235,.12));border-radius:2px}
.ddt-hf-live .ddt-hf-field::after{content:attr(data-n)}
.ddt-hf-rule{height:0;border-top:var(--ddt-hf-rule-width,1px) var(--ddt-hf-rule-style,dashed) var(--ddt-hf-rule,#94a3b8);pointer-events:none}
.ddt-hf-tag{padding:3px 8px;font:12px/1.2 system-ui,sans-serif;white-space:nowrap;pointer-events:none;background:var(--ddt-hf-tag-bg,#e6edfb);color:var(--ddt-hf-tag-color,#334155);border:1px solid var(--ddt-hf-rule,#94a3b8);border-top:0;border-radius:0 0 4px 4px}
.ddt-hf-tag.ddt-hf-tag-above{transform:translateY(-100%);border:1px solid var(--ddt-hf-rule,#94a3b8);border-bottom:0;border-radius:4px 4px 0 0}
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
.ddt-pcdoc{display:none}
@media print{
/* The print copy (print-copy.ts) stands in the place of the editor while it exists: only it is printed. */
.ddt-paper:has(>.ddt-pcdoc)>.ddt-host:not(.ddt-pcdoc){display:none!important}
.ddt-paper>.ddt-pcdoc{display:block}
.ddt-root{background:none;padding:0;overflow:visible;display:block}
.ddt-paper{width:auto!important;height:auto!important;background:none!important;margin:0}
.ddt-host .ProseMirror{padding:0!important;min-height:0!important}
.ddt-pagebreak,.ddt-pb-fill{display:block!important;width:auto!important;height:0!important;break-after:page;page-break-after:always}
.ddt-pb-line[data-ddt-gap]{display:inline!important;width:auto!important}
tr.ddt-pagebreak,tr.ddt-pagebreak>td{height:0!important}
/* Firefox takes no page break after a table row that is drawn as a block: between two rows of a table the break stays a row (-moz-orient is a property only its engine has). */
/* The line of a quote that such a row draws (print-copy.ts) is taken out of the row, or it would be a cell of its own and push the spacer cell to the next column. */
@supports (-moz-orient:inline){tr.ddt-pagebreak{display:table-row!important}tr.ddt-pagebreak>ddt-bar{position:absolute!important}}
.ddt-host .ProseMirror .selectedCell{background-image:none}
.ddt-cards,.ddt-pagenum,.ddt-rowcuts,.ddt-own-caret,.ddt-hf-layer{display:none}
.ddt-hf-editing .ddt-host .ProseMirror{opacity:1!important}
/* The page number of a browser without page margin boxes (set just before printing, see markPrintNumbers in editor.ts): the page break that
   opens the page moves to the top of the sheet (it has no height) and its number is drawn from there down to the height the screen draws it at, in the bottom margin (--ddt-pn-top),
   as wide as the text area (--ddt-pn-w, from the left edge of the editor: the break itself is not positioned, so the box is placed against the editor, and
   stays at its own place from the top, top:auto). A box laid out over the end of the content, not from the top of the sheet,
   would stand wrong whenever the browser fits a different number of lines on a sheet than the screen does. It takes no room. */
.ddt-host .ProseMirror [data-ddt-pnb]{break-before:page!important;page-break-before:always!important;break-after:auto!important;page-break-after:auto!important}
.ddt-host .ProseMirror[data-ddt-pn]{position:relative}
.ddt-host .ProseMirror [data-ddt-pn]::after,.ddt-host .ProseMirror[data-ddt-pn]::after{content:attr(data-ddt-pn);display:block;position:absolute;left:0;width:var(--ddt-pn-w,auto);height:16px;text-align:right;white-space:nowrap;color:#333;font:10pt/16px system-ui,sans-serif}
.ddt-host .ProseMirror [data-ddt-pn]::after{top:auto;margin-top:var(--ddt-pn-top,0)}
.ddt-host .ProseMirror[data-ddt-pn]::after{top:var(--ddt-pn-top,0)}
/* Firefox: the opener of a sheet holds its header, footer and number itself (see anchorPrintBoxes in print-copy.ts; nothing else sets the attribute). */
.ddt-host .ProseMirror [data-ddt-open]{position:relative!important}
.ddt-host .ProseMirror [data-ddt-open]>.ddt-hf-printed{top:0!important;left:var(--ddt-open-x,0px)!important;width:var(--ddt-open-w,100%)!important}
.ddt-host .ProseMirror [data-ddt-open][data-ddt-pn]::after{top:var(--ddt-pn-top,0);left:var(--ddt-open-x,0px);margin-top:0}
.ddt-host .ProseMirror table{-webkit-mask-image:none!important;mask-image:none!important}
.ddt-host .ProseMirror [data-ddt-clip]{clip-path:none!important}
/* A quote over pages is clipped beside its text on the screen; the sheets of the printer are not those. Not in the print copy: there a quote in a window of a table keeps the clip. */
.ddt-host:not(.ddt-pcdoc) .ProseMirror [data-ddt-cut]{clip-path:none!important}
/* A table as wide as the page has its right line on the very edge of the printable area, and the printer thins it there (0.5pt of
   0.75pt, and a preview of it can drop it). One pixel off the width keeps the whole line inside; the text keeps its lines and pages.
   Only tables that stand on the page itself: one in a cell is not at the edge. A table with a split row has its own rule below. */
.ddt-host .ProseMirror>table:not([data-ddt-split]){width:calc(100% - 1px)}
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
/* The header rows drawn again over the top of the sheet where a split row goes on (.ddt-rh-float). On screen the copy is placed from numbers measured in the
   screen layout (its left edge, its width, and how far the strip lies under the page top: the row's top border and padding). The printer lays the table out
   again, and the copy then stood 1.5px too far left and 2px too high in a Safari 27 print (its top and left lines fell outside the printable area and were cut off;
   Chrome printed its left line missing too). In print the copy is placed from the table itself instead: from its left edge, as wide as it, from the place where
   the strip stands. The part of the row that goes on a sheet starts with that strip, so the row's own top border and padding are not drawn there: the row above
   draws the line, and the gap they left is a margin on the first block and on the strip, which keeps every line where it was. */
.ddt-host .ProseMirror table[data-ddt-split]:has(.ddt-rh-float){position:relative}
.ddt-host .ProseMirror table[data-ddt-split] .ddt-rh-gap{position:static}
.ddt-host .ProseMirror table[data-ddt-split] .ddt-rh-float{left:0!important;width:100%!important;top:auto!important}
.ddt-host .ProseMirror table[data-ddt-split]:has(.ddt-rh-float)>tbody>tr[data-ddt-split-row]:not(:first-child)>:is(td,th){border-top-width:0;padding-top:0}
.ddt-host .ProseMirror table[data-ddt-split]:has(.ddt-rh-float)>tbody>tr[data-ddt-split-row]:not(:first-child)>:is(td,th)>:first-child{margin-top:2px}
.ddt-host .ProseMirror table[data-ddt-split]:has(.ddt-rh-float)>tbody>tr[data-ddt-split-row]:not(:first-child)>:is(td,th) .ddt-rh-gap{margin-bottom:3px}
.ddt-host .ProseMirror table[data-ddt-split]:has(.ddt-rh-float)>tbody>tr:not([data-ddt-split-row]):has(+tr[data-ddt-split-row]:not(:first-child))>*{border-bottom-width:1px}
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
 *
 * `numberInDocument` is true for a browser without page margin boxes: it prints the number as a box in the document (markPrintNumbers).
 * `numberBottomMm`: how far above the bottom edge of the sheet the number stands (`--ddt-page-number-bottom`, default PAGE_NUMBER_BOTTOM_MM).
 * `reserveBottomMm` (0 = none): the room the text leaves for the number (see `pageMetricsPx`). A browser with margin boxes prints the number in the bottom margin,
 * which then is at least this high, or the box would be too small for its padding and the number would be pushed to the edge of the sheet; the text stops
 * above it anyway, so no line moves. A margin that is larger is kept as it is.
 */
export function printPageRules(
  layout: PageLayout,
  pageNumbers: boolean,
  id: string,
  ownTotal?: number,
  numberInDocument = false,
  numberBottomMm: number = PAGE_NUMBER_BOTTOM_MM,
  reserveBottomMm = 0,
  sheet?: PrintSheetMargins,
): { fallback: string; named: string } {
  const m = layout.marginsMm
  const { width, height } = pageSizeMm(layout)
  // The number is a box in the document (`numberInDocument`: no page margin boxes): the bottom margin leaves room for it, see PRINT_NUMBER_BOTTOM_MARGIN_MM.
  const bottom = !pageNumbers ? m.bottom : numberInDocument ? Math.min(m.bottom, PRINT_NUMBER_BOTTOM_MARGIN_MM, numberBottomMm) : Math.max(m.bottom, reserveBottomMm)
  // With a header or footer to print (`sheet`) the top and bottom margins of `@page` are small, so the header and the footer stand inside the page area
  // (a browser clips what is drawn in the margin of `@page`); the editor gives the text its real top margin itself (print-copy.ts).
  // Both lengths written out: it covers every size and landscape with one form, and custom sizes have no name.
  const pageBox = `size:${width}mm ${height}mm;margin:${sheet ? sheet.topMm : m.top}mm ${m.right}mm ${sheet ? sheet.bottomMm : bottom}mm ${m.left}mm;`
  // The text area is exactly as wide in print as on screen, so the lines break in the same places on any paper. Safari takes the paper size from its print
  // dialog, not from `size` above: on a larger paper than the document the text would wrap at the width of that paper while the tables keep theirs.
  // `min-width` too: Safari 27.0.1 lays a page out 1.25 times narrower than it is and prints the result 6.7 % too large, unless something is as wide
  // as the page area: then it shrinks the page back to the real size (WebCore PrintContext::computeAutomaticScaleFactor).
  const textWidth = `${Math.max(1, Math.round((width - m.left - m.right) * 1000) / 1000)}mm!important`
  const printWidth = `[data-ddt-id="${id}"][data-ddt-print-only] .ddt-paper{width:${textWidth};min-width:${textWidth}}`
  // Page numbers are printed by the browser into the bottom right corner of the margin ("n / N"), as high above the bottom edge of the
  // sheet as on screen (the margin box spans the whole bottom margin: bottom-aligned, padded by the same distance); a browser without
  // support for page margin boxes ignores the rule, and the editor draws the number into the document instead (markPrintNumbers).
  const box = (content: string): string => `@bottom-right{content:${content};font:10pt/${PAGE_NUMBER_LINE_PX}px system-ui,sans-serif;color:#333;vertical-align:bottom;padding-bottom:${numberBottomMm}mm}`
  // While a header or footer is printed (`sheet`) the margin of `@page` is too small for a margin box: the number is drawn into the document (the editor does it), also in Chrome.
  const numbers = pageNumbers && !sheet ? box('counter(page) " / " counter(pages)') : ''
  const own = pageNumbers && !sheet && ownTotal !== undefined ? `counter-increment:${id}-page;${box(`counter(${id}-page) " / ${ownTotal}"`)}` : numbers
  // Firefox does not read the rules of a named `@page`, and printed a blank sheet for the break before the first editor and another one where the named page
  // ends. So it gets no page name, and a new sheet only before an editor that follows another one. `-moz-orient` is a property that only its engine has.
  const editor = `[data-ddt-id="${id}"][data-ddt-print-only]`
  const holdsOne = ':is(.ddt-root[data-ddt-print-only],:has(.ddt-root[data-ddt-print-only]))'
  const firefox = `@supports (-moz-orient:inline){${editor}{page:auto;break-before:auto}${holdsOne}~${editor},${holdsOne}~* ${editor}{break-before:page}}`
  return {
    fallback: `@media print{@page{${pageBox}${numbers}}}`,
    // A named page also gets what the unnamed rules say, so an editor without numbers has to take them out again.
    // Only with `printOnly`: a host that prints its whole web page keeps one flow, without a forced sheet before the editor.
    named: `@media print{@page ${id}{${pageBox}${own || '@bottom-right{content:none}'}}${editor}{page:${id};break-before:page}${firefox}${printWidth}}`,
  }
}
