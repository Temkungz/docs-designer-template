import { PAGE_GAP_PX, pageMetricsPx, type PageLayout } from '../spec/index.js'

export const BASE_CSS = `
.ddt-root{position:relative;box-sizing:border-box;background:#e9ebef;padding:24px 0;overflow:auto;display:flex}
.ddt-root *,.ddt-root *::before,.ddt-root *::after{box-sizing:border-box}
.ddt-paper{position:relative;flex:none;margin:0 auto}
.ddt-host{position:relative}
.ddt-host .ProseMirror{outline:none;color:#111;background:transparent;font-family:'TH Sarabun New','THSarabunNew','Sarabun','Noto Sans Thai','Leelawadee UI',Tahoma,sans-serif;font-size:16pt;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;font-variant-ligatures:none;-webkit-font-smoothing:antialiased}
.ddt-host .ProseMirror p,.ddt-host .ProseMirror h1,.ddt-host .ProseMirror h2,.ddt-host .ProseMirror h3,.ddt-host .ProseMirror li{margin:0}
.ddt-host .ProseMirror p{min-height:1em}
.ddt-host .ProseMirror p+p{margin-top:0}
.ddt-host .ProseMirror h1{font-size:1.6em;font-weight:700}
.ddt-host .ProseMirror h2{font-size:1.35em;font-weight:700}
.ddt-host .ProseMirror h3{font-size:1.15em;font-weight:700}
.ddt-host .ProseMirror ul,.ddt-host .ProseMirror ol{margin:0;padding-left:1.6em}
.ddt-host .ProseMirror table{border-collapse:collapse;width:100%;table-layout:fixed}
.ddt-host .ProseMirror td,.ddt-host .ProseMirror th{border:1px solid #444;padding:2px 6px;vertical-align:top}
.ddt-host .ProseMirror th{font-weight:700;background:#f3f4f6}
.ddt-host .ProseMirror blockquote{margin:0;padding-left:12px;border-left:3px solid #bbb}
.ddt-host .ProseMirror [data-unknown-type]{display:inline-block;padding:0 4px;border:1px dashed #999;border-radius:3px;color:#666;font-size:.7em}
.ddt-pagebreak{display:block;margin:0;padding:0;border:0;pointer-events:none;user-select:none;-webkit-user-select:none}
.ddt-pb-line{white-space:normal}
.ddt-pb-fill{display:inline-block;width:100%;vertical-align:top}
tr.ddt-pagebreak,tr.ddt-pagebreak>td{display:table-row;border:0;padding:0;background:transparent}
.ddt-pagenum{position:absolute;left:0;right:0;text-align:center;color:#555;font:12px/16px system-ui,sans-serif;pointer-events:none;user-select:none}
@media print{
.ddt-root{background:none;padding:0;overflow:visible;display:block}
.ddt-paper{width:auto!important;height:auto!important;background:none!important;margin:0}
.ddt-host .ProseMirror{padding:0!important;min-height:0!important}
.ddt-pagebreak,.ddt-pb-fill{display:block!important;width:auto!important;height:0!important;break-after:page;page-break-after:always}
tr.ddt-pagebreak,tr.ddt-pagebreak>td{height:0!important}
.ddt-pagenum{display:none}
}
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

/** CSS that depends on the layout, applied to the paper + editor by the editor itself. */
export function paperBackground(layout: PageLayout): { backgroundImage: string; backgroundSize: string } {
  const m = pageMetricsPx(layout)
  const h = m.pageHeight
  const edge = '#cfd3da'
  return {
    backgroundImage: `linear-gradient(to bottom, ${edge} 0, ${edge} 1px, #fff 1px, #fff ${h - 1}px, ${edge} ${h - 1}px, ${edge} ${h}px, transparent ${h}px, transparent ${h + PAGE_GAP_PX}px)`,
    backgroundSize: `100% ${m.pitch}px`,
  }
}

export function printPageRule(layout: PageLayout): string {
  const m = layout.marginsMm
  return `@media print{@page{size:A4;margin:${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm}}`
}
