import { Editor, getSchema, type AnyExtension } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import {
  PAGE_GAP_PX,
  fromEditorContent,
  headerFooterDistancesMm,
  headerFooterSlotForPage,
  mmToPx,
  replaceHeaderFooterSet,
  toEditorContent,
  type HeaderFooterJson,
  type HeaderFooterKind,
  type HeaderFooterSlot,
  type JsonNode,
  type PageLayout,
  type PageMetricsPx,
  type ResolvedHeaderFooterOptions,
} from '../spec/index.js'
import { knownTypes } from './content-io.js'
import { createHeaderFooterExtensions, type CreateExtensionsOptions, type HeaderFooterFieldName } from './extensions/index.js'

/**
 * The header and the footer of one page are open together, like a mode of the editor (Word does the same): this says which of the two has the caret,
 * and the set (`default` or `first`) that its kind shares on every page.
 */
export interface HeaderFooterEditing {
  /** The side that has the caret now (the one that was clicked, or the last one that was clicked in). */
  kind: HeaderFooterKind
  /** The set that is edited on that side: `first` for page 1 while the layout has a different first page, else `default`. */
  slot: HeaderFooterSlot
  /** The page whose header and footer are open (0-based). */
  page: number
}

/** What the editing of a header and a footer needs from the editor that owns the pages. */
export interface HeaderFooterEditHost {
  doc: Document
  /** The element of the editor: it carries the classes and the attributes of the mode, and takes the double clicks. */
  root: HTMLElement
  /** The layer of the header and the footer (as large as the paper). */
  layer: HTMLElement
  /** The body of the pages: it is dimmed and left alone while a header or footer is edited. */
  body: HTMLElement
  settings: ResolvedHeaderFooterOptions
  extensionOptions: Pick<CreateExtensionsOptions, 'thaiInputCheck' | 'keepUnknownMarks'>
  getLayout(): PageLayout
  getMetrics(): PageMetricsPx
  getPageCount(): number
  getSets(): HeaderFooterJson | undefined
  /** Whether the document may be edited now (the mode is `edit` and the feature is on). */
  canEdit(): boolean
  /** Makes `next` the header and the footer of the document: the pages are laid out again and the host is told. */
  apply(next: HeaderFooterJson | undefined): void
  /** The change that was made while the mode was on, put into the undo history of the document as one step (the header and the footer together). */
  record(before: HeaderFooterJson | undefined, after: HeaderFooterJson | undefined): void
  /** The editor that is used changed (the mode began or ended, or the caret went to the other side). */
  activeChanged(): void
  /** The caret goes back to the body. */
  focusBody(): void
  /** Puts the caret of the body at this place of the screen (a double click in the text while a header was open). */
  placeBodyCaret(x: number, y: number): void
}

export interface HeaderFooterEditor {
  /** Opens the header and the footer of `page` (0-based) together, with the caret in `kind`. When they are open already, the caret goes there. */
  open(kind: HeaderFooterKind, page: number, at?: { x: number; y: number }): boolean
  /** Closes both. The change was already made while typing; `record` puts it into the undo history. */
  close(options?: { record?: boolean; focusBody?: boolean }): void
  editing(): HeaderFooterEditing | null
  /** The small editor of the side that has the caret. */
  tiptap(): Editor | null
  insertField(field: HeaderFooterFieldName): boolean
  /** The layout, the pages or the room changed: the boxes and the lines are put in their place again, and follow `differentFirstPage`. */
  sync(): void
  destroy(): void
}

const emptySet = (): JsonNode => ({ type: 'doc', content: [{ type: 'paragraph' }] })

/** The longest time between the first click of a double click and its `dblclick` for the area of the first click to count (the system double click time is 500 ms at most on the usual systems). */
const FIRST_CLICK_MS = 900
/** A touch that follows another one closer than this (ms and px) is a double tap. */
const DOUBLE_TAP_MS = 450
const DOUBLE_TAP_PX = 30
const KINDS: HeaderFooterKind[] = ['header', 'footer']

/** One side of the open page: the box, the small editor in it, and the set it edits. */
interface Side {
  kind: HeaderFooterKind
  slot: HeaderFooterSlot
  box: HTMLElement
  mini: Editor
  /** Something was typed here. A side that was only opened is never written back (the editor writes its text a little differently from the stored one, and that is not an edit). */
  dirty: boolean
}

/** The line and the tab of one header or footer of one page. */
interface Mark {
  kind: HeaderFooterKind
  page: number
  rule: HTMLElement
  tag: HTMLElement
}

export function createHeaderFooterEditor(host: HeaderFooterEditHost): HeaderFooterEditor {
  const { doc, root, layer, body, settings } = host
  const labels = settings.labels
  /** The page that is open (0-based), null while the mode is off. */
  let page: number | null = null
  let active: HeaderFooterKind = 'header'
  let header: Side | null = null
  let footer: Side | null = null
  let marksEl: HTMLElement | null = null
  let marks: Mark[] = []
  let before: HeaderFooterJson | undefined
  let lastTap: { time: number; x: number; y: number } | null = null

  const schemaOf = (extensions: AnyExtension[]) => getSchema(extensions)
  const sides = (): Side[] => [header, footer].filter((side): side is Side => side !== null)
  const sideOf = (kind: HeaderFooterKind): Side | null => (kind === 'header' ? header : footer)
  const current = (): HeaderFooterEditing | null => {
    const side = page === null ? null : sideOf(active)
    return side && page !== null ? { kind: side.kind, slot: side.slot, page } : null
  }

  const paperHeight = (): number => host.getPageCount() * host.getMetrics().pitch - PAGE_GAP_PX

  /** Where on the paper a point of the screen is: the page, the part of it and the distance down the page. `null` outside the pages. */
  const zoneAt = (clientX: number, clientY: number): { kind: HeaderFooterKind | 'body'; page: number } | null => {
    const rect = layer.getBoundingClientRect()
    const scale = layer.offsetWidth > 0 ? rect.width / layer.offsetWidth : 1
    if (!(scale > 0)) return null
    const x = (clientX - rect.left) / scale
    const y = (clientY - rect.top) / scale
    const m = host.getMetrics()
    if (x < 0 || x > m.pageWidth || y < 0) return null
    const pageAt = Math.floor(y / m.pitch)
    if (pageAt < 0 || pageAt >= host.getPageCount()) return null
    const inPage = y - pageAt * m.pitch
    if (inPage > m.pageHeight) return null
    if (inPage < m.marginTop) return { kind: 'header', page: pageAt }
    // The room of the footer is part of the area that the text leaves free, so the edge of the text is where the footer begins.
    if (inPage > m.marginTop + m.contentHeight) return { kind: 'footer', page: pageAt }
    return { kind: 'body', page: pageAt }
  }

  const labelOf = (kind: HeaderFooterKind, slot: HeaderFooterSlot): string =>
    kind === 'header' ? (slot === 'first' ? labels.firstPageHeader : labels.header) : slot === 'first' ? labels.firstPageFooter : labels.footer

  /**
   * The line and the tab of every header and footer of every page: the mode shows where they end on all pages, not only on the open one. The line runs
   * from one edge of the paper to the other (the text keeps its margins). The pages that are not open have the line at the edge of the text area; the
   * open one never cuts through its box: a footer stands 24 mm from the sheet's edge, which is higher than a small bottom margin, so the edge of the
   * text (the room the footer takes) is used where it is the higher one, and the top of the box where the set is still empty.
   */
  const updateMarks = (): void => {
    if (page === null) return
    const count = host.getPageCount()
    const m = host.getMetrics()
    const distance = headerFooterDistancesMm(host.getLayout(), settings)
    if (!marksEl) {
      marksEl = doc.createElement('div')
      marksEl.className = 'ddt-hf-marks'
      marksEl.setAttribute('aria-hidden', 'true')
      layer.appendChild(marksEl)
    }
    if (marks.length !== count * 2) {
      marksEl.textContent = ''
      marks = []
      for (let p = 0; p < count; p++) {
        for (const kind of KINDS) {
          const rule = doc.createElement('div')
          rule.className = 'ddt-hf-rule'
          rule.setAttribute('data-ddt-hf-rule', kind)
          const tag = doc.createElement('div')
          tag.className = `ddt-hf-tag${kind === 'footer' ? ' ddt-hf-tag-above' : ''}`
          tag.setAttribute('data-ddt-hf-tag', kind)
          marksEl.append(rule, tag)
          marks.push({ kind, page: p, rule, tag })
        }
      }
    }
    for (const mark of marks) {
      const top = mark.page * m.pitch
      const side = mark.page === page ? sideOf(mark.kind) : null
      let y: number
      if (mark.kind === 'header') y = side ? top + Math.max(m.marginTop, mmToPx(distance.header) + side.box.offsetHeight) : top + m.marginTop
      else y = side ? top + Math.min(m.marginTop + m.contentHeight, m.pageHeight - mmToPx(distance.footer) - side.box.offsetHeight) : top + m.marginTop + m.contentHeight
      mark.rule.style.cssText = `position:absolute;left:0;width:${m.pageWidth}px;top:${y}px`
      mark.tag.style.cssText = `position:absolute;left:${m.marginLeft}px;top:${y}px`
      const text = labelOf(mark.kind, headerFooterSlotForPage(mark.page, host.getLayout()))
      if (mark.tag.textContent !== text) mark.tag.textContent = text
    }
  }

  const place = (): void => {
    if (page === null) return
    const m = host.getMetrics()
    const distance = headerFooterDistancesMm(host.getLayout(), settings)
    const top = page * m.pitch
    for (const side of sides()) {
      side.box.style.left = `${m.marginLeft}px`
      side.box.style.width = `${m.contentWidth}px`
      if (side.kind === 'header') {
        side.box.style.top = `${top + mmToPx(distance.header)}px`
        side.box.style.bottom = ''
      } else {
        // The footer is anchored by its lower edge, so it grows upwards while it is typed in, like the drawn footers.
        side.box.style.top = ''
        side.box.style.bottom = `${paperHeight() - (top + m.pageHeight - mmToPx(distance.footer))}px`
      }
    }
    updateMarks()
  }

  const setNumbers = (): void => {
    if (page === null) return
    for (const side of sides()) {
      const storage = side.mini.storage.headerFooterFieldNumbers as { page: number; pages: number } | undefined
      if (!storage) continue
      storage.page = page + 1
      storage.pages = host.getPageCount()
      side.mini.view.dispatch(side.mini.state.tr.setMeta('ddtHfFields', true))
    }
  }

  const describe = (): void => {
    if (page === null) return
    for (const side of sides()) {
      const text = labels.editorLabel.replace('{label}', labelOf(side.kind, side.slot)).replace('{n}', String(page + 1))
      side.mini.view.dom.setAttribute('aria-label', text)
    }
    const now = current()
    if (now) root.setAttribute('data-ddt-hf-editing', `${now.kind}:${now.slot}:${now.page + 1}`)
  }

  const commit = (side: Side): void => {
    const set = fromEditorContent(side.mini.getJSON() as JsonNode)
    const sets = host.getSets()
    const next = replaceHeaderFooterSet(sets, side.kind, side.slot, set)
    if (JSON.stringify(next ?? null) !== JSON.stringify(sets ?? null)) host.apply(next)
  }
  const commitAll = (): void => {
    for (const side of sides()) if (side.dirty) commit(side)
  }

  /** Builds the editor of one set into a box. Returns null when the stored set cannot be loaded (the mode is then not opened, so it is not overwritten). */
  const mount = (kind: HeaderFooterKind, slot: HeaderFooterSlot, pageAt: number): Side | null => {
    const extensions = createHeaderFooterExtensions(host.extensionOptions)
    const stored = host.getSets()?.[kind]?.[slot]
    let content: JsonNode
    try {
      content = toEditorContent(stored ?? emptySet(), knownTypes(schemaOf(extensions)), () => undefined)
      schemaOf(extensions).nodeFromJSON(content).check()
    } catch {
      return null
    }
    const box = doc.createElement('div')
    box.className = `ddt-hf-live ddt-${kind}`
    box.setAttribute('data-ddt-hf-live', kind)
    box.setAttribute('data-ddt-page', String(pageAt + 1))
    box.style.position = 'absolute'
    layer.append(box)
    // `mini` is set below: the editor's callbacks need the side that holds it.
    const side: Side = { kind, slot, box, mini: null as unknown as Editor, dirty: false }
    side.mini = new Editor({
      element: box,
      extensions,
      content,
      editable: true,
      editorProps: {
        attributes: { role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' },
        handleKeyDown: (_view, event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return false
          event.preventDefault()
          close({ focusBody: true })
          return true
        },
      },
      onUpdate: () => {
        side.dirty = true
        commit(side)
      },
    })
    // The caret may come into this side by a click on its box, by the keyboard or by a screen reader: the toolbar follows it.
    box.addEventListener('focusin', () => {
      if (page === null || active === kind || sideOf(kind) !== side) return
      active = kind
      describe()
      host.activeChanged()
    })
    return side
  }

  const mountBoth = (pageAt: number): boolean => {
    const slot = headerFooterSlotForPage(pageAt, host.getLayout())
    const first = mount('header', slot, pageAt)
    const second = first ? mount('footer', slot, pageAt) : null
    if (!first || !second) {
      first?.mini.destroy()
      first?.box.remove()
      return false
    }
    header = first
    footer = second
    return true
  }

  const unmountBoth = (): void => {
    for (const side of sides()) {
      side.mini.destroy()
      side.box.remove()
    }
    header = footer = null
    marksEl?.remove()
    marksEl = null
    marks = []
  }

  const setMode = (on: boolean): void => {
    root.classList.toggle('ddt-hf-editing', on)
    if (!on) root.removeAttribute('data-ddt-hf-editing')
    // The body is out of reach while a header is edited: no focus, no reading by a screen reader, no click.
    if ('inert' in body) (body as HTMLElement & { inert: boolean }).inert = on
  }

  /** The caret goes to the clicked place of a side, else to the end of its text. The focus is taken at once (Tiptap's `focus` waits for the next frame, and a key pressed in between would be lost). */
  function focusAt(side: Side | null, at?: { x: number; y: number }): void {
    if (!side) return
    const { mini } = side
    const pos = at ? mini.view.posAtCoords({ left: at.x, top: at.y }) : null
    mini.view.dispatch(mini.state.tr.setSelection(pos ? TextSelection.near(mini.state.doc.resolve(pos.pos)) : TextSelection.atEnd(mini.state.doc)))
    mini.view.focus()
  }

  /** The caret goes to the other side of the page that is open (or stays), and the toolbar follows. */
  function activate(kind: HeaderFooterKind, at?: { x: number; y: number }): void {
    const changed = active !== kind
    active = kind
    focusAt(sideOf(kind), at)
    if (changed) {
      describe()
      host.activeChanged()
    }
  }

  /**
   * Scrolls to the side that was asked for without pointing at it (the menu, `editHeaderFooter()`): it can be off the screen, or under a
   * toolbar that stays at the top, where typing does not bring it out. The middle of the window is clear of that and of an on-screen keyboard;
   * where the toolbar reaches past the middle (a short window), the box goes to the bottom instead.
   */
  const reveal = (kind: HeaderFooterKind): void => {
    const box = sideOf(kind)?.box
    if (!box?.scrollIntoView) return
    // At once, whatever the page's `scroll-behavior`: where the box landed is looked at right after.
    box.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
    const { left, right, top } = box.getBoundingClientRect()
    const x = (Math.max(left, 0) + Math.min(right, box.ownerDocument.documentElement.clientWidth)) / 2
    const over = (box.getRootNode() as Document | ShadowRoot).elementFromPoint?.(x, top + 1)
    if (over && !box.contains(over)) box.scrollIntoView({ behavior: 'instant', block: 'end', inline: 'nearest' })
  }

  function open(kind: HeaderFooterKind, pageIndex: number, at?: { x: number; y: number }): boolean {
    if (!host.canEdit()) return false
    const count = host.getPageCount()
    const target = Math.min(Math.max(0, Math.floor(Number.isFinite(pageIndex) ? pageIndex : 0)), count - 1)
    if (page === target && header && footer) {
      activate(kind, at)
      if (!at) reveal(kind)
      return true
    }
    const wasOpen = page !== null
    if (wasOpen) {
      // Another page: the text is already in the document, so only the boxes move.
      commitAll()
      unmountBoth()
    } else {
      before = host.getSets() ? (JSON.parse(JSON.stringify(host.getSets())) as HeaderFooterJson) : undefined
    }
    page = target
    active = kind
    if (!mountBoth(target)) {
      page = null
      if (wasOpen) {
        const after = host.getSets()
        setMode(false)
        if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) host.record(before, after)
        before = undefined
        host.activeChanged()
      }
      return false
    }
    setMode(true)
    place()
    describe()
    setNumbers()
    focusAt(sideOf(kind), at)
    host.activeChanged()
    // Last: the toolbar has its buttons of this mode now, and may be taller than before.
    if (!at) reveal(kind)
    return true
  }

  function close(options: { record?: boolean; focusBody?: boolean } = {}): void {
    if (page === null) return
    const recording = options.record !== false
    commitAll()
    page = null
    unmountBoth()
    setMode(false)
    const after = host.getSets()
    // Opened and closed without a change: no step in the history, no change event (nothing was applied).
    if (recording && JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) host.record(before, after)
    before = undefined
    host.activeChanged()
    if (options.focusBody !== false) host.focusBody()
  }

  // ---- the mouse, the finger and the keyboard in the pages -----------------------------------------------

  const insideBox = (target: EventTarget | null): boolean => target instanceof Node && sides().some((side) => side.box.contains(target))

  /**
   * Where the first click of a double click landed. That first click puts the caret in the text as usual, and the browser may scroll the page to the caret
   * (a click in the bottom margin of a page whose last paragraph goes on to the next page does); the second click then lands somewhere else on the screen,
   * and a double click that was made in the footer of page 1 would open the header of page 2. So the area is taken from the first click.
   */
  let firstClick: { time: number; zone: ReturnType<typeof zoneAt> } | null = null

  const onDblClick = (event: MouseEvent): void => {
    if (!settings.doubleClickToEdit || !host.canEdit() || insideBox(event.target)) return
    const first = firstClick && Date.now() - firstClick.time < FIRST_CLICK_MS ? firstClick.zone : undefined
    firstClick = null
    const zone = first ?? zoneAt(event.clientX, event.clientY)
    if (!zone) return
    if (zone.kind === 'body') {
      if (page === null) return
      event.preventDefault()
      event.stopPropagation()
      const { clientX, clientY } = event
      close({ focusBody: false })
      host.placeBodyCaret(clientX, clientY)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    open(zone.kind, zone.page, { x: event.clientX, y: event.clientY })
  }

  const onMouseDown = (event: MouseEvent): void => {
    if (event.button === 0 && event.detail === 1 && !insideBox(event.target)) firstClick = { time: Date.now(), zone: zoneAt(event.clientX, event.clientY) }
    if (page === null || event.button !== 0 || insideBox(event.target)) return
    const zone = zoneAt(event.clientX, event.clientY)
    // A click in the dimmed body does not take the caret away from the boxes; a double click there closes them (onDblClick).
    event.preventDefault()
    if (!zone || zone.kind === 'body') return
    const at = { x: event.clientX, y: event.clientY }
    // Another page: its header and footer open. The other side of this page: the caret goes there. The same side: the caret goes to its text.
    if (zone.page !== page) open(zone.kind, zone.page, at)
    else if (zone.kind !== active) activate(zone.kind, at)
    else focusAt(sideOf(active))
  }

  // A double tap: touch screens do not always send `dblclick`.
  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch' || !settings.doubleClickToEdit || !host.canEdit()) return
    const last = lastTap
    lastTap = { time: Date.now(), x: event.clientX, y: event.clientY }
    if (!last || lastTap.time - last.time > DOUBLE_TAP_MS || Math.hypot(lastTap.x - last.x, lastTap.y - last.y) > DOUBLE_TAP_PX || insideBox(event.target)) return
    lastTap = null
    const zone = zoneAt(event.clientX, event.clientY)
    if (!zone) return
    if (zone.kind === 'body') {
      if (page === null) return
      close({ focusBody: false })
      host.placeBodyCaret(event.clientX, event.clientY)
      return
    }
    open(zone.kind, zone.page, { x: event.clientX, y: event.clientY })
  }

  root.addEventListener('dblclick', onDblClick, true)
  root.addEventListener('mousedown', onMouseDown, true)
  root.addEventListener('pointerup', onPointerUp, true)

  return {
    open,
    close,
    editing: () => current(),
    tiptap: () => sideOf(active)?.mini ?? null,
    insertField(field) {
      const mini = sideOf(active)?.mini
      if (!mini) return false
      return mini.chain().focus().insertContent({ type: field }).run()
    },
    sync() {
      if (page === null) return
      const pageAt = Math.min(page, host.getPageCount() - 1)
      const slot = headerFooterSlotForPage(pageAt, host.getLayout())
      if (pageAt !== page || slot !== header?.slot) {
        // The first page became different (or the same again), or the pages are fewer: the boxes show the other sets of the page that is left.
        const keep = before
        const kind = active
        commitAll()
        unmountBoth()
        page = pageAt
        before = keep
        if (!mountBoth(pageAt)) {
          page = null
          before = undefined
          setMode(false)
          host.activeChanged()
          return
        }
        active = kind
        describe()
        focusAt(sideOf(kind))
        host.activeChanged()
      }
      setNumbers()
      place()
    },
    destroy() {
      root.removeEventListener('dblclick', onDblClick, true)
      root.removeEventListener('mousedown', onMouseDown, true)
      root.removeEventListener('pointerup', onPointerUp, true)
      page = null
      unmountBoth()
      setMode(false)
    },
  }
}
