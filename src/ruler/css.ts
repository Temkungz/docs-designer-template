/**
 * The ruler stylesheet as a string, so the library works without any bundler CSS loader.
 * KEEP IN SYNC with src/styles/ruler.css (a unit test fails if they differ).
 * `createRuler` mounts it once per document in a <style data-ddt-ruler> element.
 */
export const rulerCss = `/*
 * Ruler styles.
 * Plain CSS, no external fonts. Every colour/size is a CSS custom property with a fallback, so a host can
 * theme the ruler by setting the variables on the ruler's container (or any ancestor):
 *
 *   --ddt-ruler-thickness      height of the horizontal / width of the vertical ruler   (24px)
 *   --ddt-ruler-bg             ruler background                                         (#f4f5f7)
 *   --ddt-ruler-zone-bg        shaded margin zones                                      (#d9dde3)
 *   --ddt-ruler-border         outline around the ruler                                 (#c5cad3)
 *   --ddt-ruler-tick           tick marks                                               (#6b7380)
 *   --ddt-ruler-text           numbers                                                  (#4a5160)
 *   --ddt-ruler-handle         margin handle                                            (#3b82f6)
 *   --ddt-ruler-handle-active  handle while hovered / dragged                           (#1d4ed8)
 *   --ddt-ruler-focus          keyboard focus ring                                      (#f59e0b)
 *   --ddt-ruler-tip-bg / --ddt-ruler-tip-text   value tooltip while dragging / focused, name tooltip on hover
 *   --ddt-ruler-indent         paragraph indent markers (only when the indent option is on)   (#4a5160)
 *   --ddt-ruler-indent-active  indent marker while hovered / dragged                         (#1d4ed8)
 */
.ddt-ruler-root {
  display: block;
  box-sizing: border-box;
}

.ddt-ruler-root--both > .ddt-ruler--horizontal {
  margin-left: var(--ddt-ruler-thickness, 24px);
}

.ddt-ruler {
  position: relative;
  box-sizing: border-box;
  flex: none;
  overflow: visible;
  background: var(--ddt-ruler-bg, #f4f5f7);
  /* inset shadow, not a border: a border would shift every position by 1px */
  box-shadow: inset 0 0 0 1px var(--ddt-ruler-border, #c5cad3);
  font: 10px/1 system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Thai', sans-serif;
  color: var(--ddt-ruler-text, #4a5160);
  user-select: none;
  -webkit-user-select: none;
}

.ddt-ruler--horizontal {
  height: var(--ddt-ruler-thickness, 24px);
}

.ddt-ruler--vertical {
  width: var(--ddt-ruler-thickness, 24px);
}

.ddt-ruler__zone {
  position: absolute;
  background: var(--ddt-ruler-zone-bg, #d9dde3);
  pointer-events: none;
}

.ddt-ruler--horizontal .ddt-ruler__zone {
  top: 0;
  bottom: 0;
}

.ddt-ruler--vertical .ddt-ruler__zone {
  left: 0;
  right: 0;
}

.ddt-ruler__ticks {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.ddt-ruler__tick {
  position: absolute;
  background: var(--ddt-ruler-tick, #6b7380);
}

.ddt-ruler--horizontal .ddt-ruler__tick {
  bottom: 0;
  width: 1px;
  height: 4px;
}

.ddt-ruler--horizontal .ddt-ruler__tick--major {
  height: 7px;
}

.ddt-ruler--horizontal .ddt-ruler__tick--label {
  height: 10px;
}

.ddt-ruler--vertical .ddt-ruler__tick {
  right: 0;
  height: 1px;
  width: 4px;
}

.ddt-ruler--vertical .ddt-ruler__tick--major {
  width: 7px;
}

.ddt-ruler--vertical .ddt-ruler__tick--label {
  width: 10px;
}

.ddt-ruler__label {
  position: absolute;
  font-size: 10px;
  line-height: 10px;
  color: var(--ddt-ruler-text, #4a5160);
  white-space: nowrap;
}

.ddt-ruler--horizontal .ddt-ruler__label {
  left: 0;
  bottom: 12px;
  transform: translateX(-50%);
}

.ddt-ruler--vertical .ddt-ruler__label {
  top: 0;
  right: 12px;
  transform: translateY(-50%);
}

/* The handle is a transparent 14px hit area; ::before draws the visible 6px bar. */
.ddt-ruler__handle {
  position: absolute;
  z-index: 1;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  touch-action: none;
  outline: none;
}

.ddt-ruler--horizontal .ddt-ruler__handle {
  top: 0;
  bottom: 0;
  width: 14px;
  margin-left: -7px;
  cursor: ew-resize;
}

.ddt-ruler--vertical .ddt-ruler__handle {
  left: 0;
  right: 0;
  height: 14px;
  margin-top: -7px;
  cursor: ns-resize;
}

.ddt-ruler__handle::before {
  content: '';
  position: absolute;
  border-radius: 2px;
  background: var(--ddt-ruler-handle, #3b82f6);
}

.ddt-ruler--horizontal .ddt-ruler__handle::before {
  left: 4px;
  right: 4px;
  top: 2px;
  bottom: 2px;
}

.ddt-ruler--vertical .ddt-ruler__handle::before {
  top: 4px;
  bottom: 4px;
  left: 2px;
  right: 2px;
}

.ddt-ruler__handle:hover::before,
.ddt-ruler__handle[data-dragging]::before {
  background: var(--ddt-ruler-handle-active, #1d4ed8);
}

.ddt-ruler__handle:focus-visible {
  outline: 2px solid var(--ddt-ruler-focus, #f59e0b);
  outline-offset: 1px;
}

.ddt-ruler__handle[data-dragging]:focus-visible {
  outline: none;
}

.ddt-ruler__tip {
  display: none;
  position: absolute;
  z-index: 2;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--ddt-ruler-tip-bg, #1f2430);
  color: var(--ddt-ruler-tip-text, #ffffff);
  font-size: 11px;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
  cursor: default;
}

.ddt-ruler--horizontal .ddt-ruler__tip {
  top: 100%;
  left: 50%;
  margin-top: 6px;
  transform: translateX(-50%);
}

.ddt-ruler--vertical .ddt-ruler__tip {
  left: 100%;
  top: 50%;
  margin-left: 6px;
  transform: translateY(-50%);
}

.ddt-ruler__handle[data-dragging] .ddt-ruler__tip,
.ddt-ruler__handle:focus-visible .ddt-ruler__tip {
  display: block;
}

/*
 * Paragraph indent markers (Word's three): first line (pointing down, top), hanging (pointing up, middle) and left indent (box, bottom).
 * Each marker is 8px wide, hit area and shape alike. The markers sit above the margin handles, which are 14px wide, so a margin
 * handle can still be grabbed in the 3px on each side of the markers while the indent is 0.
 */
.ddt-ruler__indent {
  position: absolute;
  z-index: 2;
  box-sizing: border-box;
  margin: 0 0 0 -4px;
  padding: 0;
  width: 8px;
  border: 0;
  background: transparent;
  touch-action: none;
  outline: none;
  cursor: ew-resize;
}

.ddt-ruler__indent[hidden] {
  display: none;
}

.ddt-ruler__indent::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: var(--ddt-ruler-indent, #4a5160);
}

.ddt-ruler__indent--firstLine {
  top: 0;
  height: 8px;
}

.ddt-ruler__indent--firstLine::before {
  clip-path: polygon(0 0, 100% 0, 100% 45%, 50% 100%, 0 45%);
}

.ddt-ruler__indent--hanging {
  top: 8px;
  height: 8px;
}

.ddt-ruler__indent--hanging::before {
  clip-path: polygon(50% 0, 100% 55%, 100% 100%, 0 100%, 0 55%);
}

.ddt-ruler__indent--left {
  top: 16px;
  height: 7px;
}

.ddt-ruler__indent:hover::before,
.ddt-ruler__indent[data-dragging]::before {
  background: var(--ddt-ruler-indent-active, #1d4ed8);
}

.ddt-ruler__indent:focus-visible {
  outline: 2px solid var(--ddt-ruler-focus, #f59e0b);
  outline-offset: 1px;
}

.ddt-ruler__indent[data-dragging]:focus-visible {
  outline: none;
}

.ddt-ruler--horizontal .ddt-ruler__indent .ddt-ruler__tip {
  top: 100%;
  left: 50%;
  margin-top: 6px;
  transform: translateX(-50%);
}

.ddt-ruler__indent[data-dragging] .ddt-ruler__tip,
.ddt-ruler__indent:focus-visible .ddt-ruler__tip {
  display: block;
}

/*
 * Hover tooltip with the name of a margin handle or indent marker. It waits a moment, like a ScreenTip, and stays away while
 * something is dragged or focused with the keyboard (the value tooltip stands in the same place then).
 */
.ddt-ruler__hint {
  display: none;
  position: absolute;
  z-index: 2;
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--ddt-ruler-tip-bg, #1f2430);
  color: var(--ddt-ruler-tip-text, #ffffff);
  font-size: 11px;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
}

.ddt-ruler--horizontal .ddt-ruler__hint {
  top: calc(var(--ddt-ruler-thickness, 24px) + 4px);
  left: 50%;
  transform: translateX(-50%);
}

/* The markers start at different heights: every hint still opens just under the ruler, clear of the other markers. */
.ddt-ruler--horizontal .ddt-ruler__indent--hanging .ddt-ruler__hint {
  top: calc(var(--ddt-ruler-thickness, 24px) - 4px);
}

.ddt-ruler--horizontal .ddt-ruler__indent--left .ddt-ruler__hint {
  top: calc(var(--ddt-ruler-thickness, 24px) - 12px);
}

.ddt-ruler--vertical .ddt-ruler__hint {
  left: 100%;
  top: 50%;
  margin-left: 6px;
  transform: translateY(-50%);
}

.ddt-ruler:not([data-dragging]) > :hover:not(:focus-visible) > .ddt-ruler__hint {
  display: block;
  animation: ddt-ruler-hint 0.1s 0.4s both;
}

@keyframes ddt-ruler-hint {
  from {
    opacity: 0;
  }
}
`

const STYLE_ATTR = 'data-ddt-ruler'
const mounted = new WeakMap<Document, { el: HTMLStyleElement; users: number }>()

/** Mounts the ruler CSS into `doc` (once, reference counted). Returns a function that releases it. */
export function mountRulerStyles(doc: Document): () => void {
  let entry = mounted.get(doc)
  if (!entry) {
    const existing = doc.head.querySelector<HTMLStyleElement>(`style[${STYLE_ATTR}]`)
    const el = existing ?? doc.createElement('style')
    if (!existing) {
      el.setAttribute(STYLE_ATTR, '')
      el.textContent = rulerCss
      doc.head.appendChild(el)
    }
    entry = { el, users: 0 }
    mounted.set(doc, entry)
  }
  entry.users++
  let released = false
  return () => {
    if (released) return
    released = true
    const current = mounted.get(doc)
    if (!current) return
    current.users--
    if (current.users <= 0) {
      current.el.remove()
      mounted.delete(doc)
    }
  }
}
