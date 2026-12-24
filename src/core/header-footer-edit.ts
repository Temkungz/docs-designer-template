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

/** Which header or footer is open for editing: the box of one page, and the set (`default` or `first`) that every page of its kind shares. */
export interface HeaderFooterEditing {
  kind: HeaderFooterKind
  /** The set that is edited: `first` for page 1 while the layout has a different first page, else `default`. */
  slot: HeaderFooterSlot
  /** The page whose box holds the editor (0-based). */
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
  /** The change that was made while the box was open, put into the undo history of the document as one step. */
  record(before: HeaderFooterJson | undefined, after: HeaderFooterJson | undefined): void
  /** The editor that is used changed (the box opened or closed). */
  activeChanged(): void
  /** The caret goes back to the body. */
  focusBody(): void
  /** Puts the caret of the body at this place of the screen (a double click in the text while a header was open). */
  placeBodyCaret(x: number, y: number): void
}

export interface HeaderFooterEditor {
  open(kind: HeaderFooterKind, page: number, at?: { x: number; y: number }): boolean
  /** Closes the box. The change was already made while typing; `record` puts it into the undo history. */
  close(options?: { record?: boolean; focusBody?: boolean }): void
  editing(): HeaderFooterEditing | null
  tiptap(): Editor | null
  insertField(field: HeaderFooterFieldName): boolean
  /** The layout, the pages or the room changed: the box is put in its place again, and follows `differentFirstPage`. */
  sync(): void
  destroy(): void
}

const emptySet = (): JsonNode => ({ type: 'doc', content: [{ type: 'paragraph' }] })

/** A touch that follows another one closer than this (ms and px) is a double tap. */
const DOUBLE_TAP_MS = 450
const DOUBLE_TAP_PX = 30

export function createHeaderFooterEditor(host: HeaderFooterEditHost): HeaderFooterEditor {
  const { doc, root, layer, body, settings } = host
  const labels = settings.labels
  let current: HeaderFooterEditing | null = null
  let mini: Editor | null = null
  let box: HTMLElement | null = null
  let rule: HTMLElement | null = null
  let tag: HTMLElement | null = null
  let before: HeaderFooterJson | undefined
  let lastTap: { time: number; x: number; y: number } | null = null

  const schemaOf = (extensions: AnyExtension[]) => getSchema(extensions)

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
    const page = Math.floor(y / m.pitch)
    if (page < 0 || page >= host.getPageCount()) return null
    const inPage = y - page * m.pitch
    if (inPage > m.pageHeight) return null
    if (inPage < m.marginTop) return { kind: 'header', page }
    if (inPage > m.pageHeight - m.marginBottom) return { kind: 'footer', page }
    return { kind: 'body', page }
  }

  const place = (): void => {
    if (!current || !box) return
    const m = host.getMetrics()
    const distance = headerFooterDistancesMm(host.getLayout(), settings)
    const top = current.page * m.pitch
    box.style.left = `${m.marginLeft}px`
    box.style.width = `${m.contentWidth}px`
    if (current.kind === 'header') {
      box.style.top = `${top + mmToPx(distance.header)}px`
      box.style.bottom = ''
    } else {
      // The footer is anchored by its lower edge, so it grows upwards while it is typed in, like the drawn footers.
      box.style.top = ''
      box.style.bottom = `${paperHeight() - (top + m.pageHeight - mmToPx(distance.footer))}px`
    }
    if (rule && tag) {
      // The line marks the edge of the area of the text, but never cuts through the box: a footer stands 24 mm from the sheet's edge, which is higher than a small
      // bottom margin, so the edge of the text (the room the footer takes) is used where it is the higher one, and the top of the box where the set is still empty.
      const boxHeight = box.offsetHeight
      const y =
        current.kind === 'header'
          ? top + Math.max(m.marginTop, mmToPx(distance.header) + boxHeight)
          : top + Math.min(m.marginTop + m.contentHeight, m.pageHeight - mmToPx(distance.footer) - boxHeight)
      rule.style.cssText = `position:absolute;left:${m.marginLeft}px;width:${m.contentWidth}px;top:${y}px`
      tag.style.cssText = `position:absolute;left:${m.marginLeft}px;top:${y}px`
      tag.classList.toggle('ddt-hf-tag-above', current.kind === 'footer')
    }
  }

  const labelOf = (editing: HeaderFooterEditing): string =>
    editing.kind === 'header' ? (editing.slot === 'first' ? labels.firstPageHeader : labels.header) : editing.slot === 'first' ? labels.firstPageFooter : labels.footer

  const setNumbers = (): void => {
    if (!mini || !current) return
    const storage = mini.storage.headerFooterFieldNumbers as { page: number; pages: number } | undefined
    if (!storage) return
    storage.page = current.page + 1
    storage.pages = host.getPageCount()
    mini.view.dispatch(mini.state.tr.setMeta('ddtHfFields', true))
  }

  const describe = (): void => {
    if (!current || !mini) return
    const text = labels.editorLabel.replace('{label}', labelOf(current)).replace('{n}', String(current.page + 1))
    mini.view.dom.setAttribute('aria-label', text)
    if (tag) tag.textContent = labelOf(current)
    root.setAttribute('data-ddt-hf-editing', `${current.kind}:${current.slot}:${current.page + 1}`)
  }

  const commit = (): void => {
    if (!mini || !current) return
    const set = fromEditorContent(mini.getJSON() as JsonNode)
    const sets = host.getSets()
    const next = replaceHeaderFooterSet(sets, current.kind, current.slot, set)
    if (JSON.stringify(next ?? null) !== JSON.stringify(sets ?? null)) host.apply(next)
  }

  /** Builds the editor of one set into the box. Returns false when the stored set cannot be loaded (it is then not opened, so it is not overwritten). */
  const mount = (editing: HeaderFooterEditing): boolean => {
    const extensions = createHeaderFooterExtensions(host.extensionOptions)
    const stored = host.getSets()?.[editing.kind]?.[editing.slot]
    let content: JsonNode
    try {
      content = toEditorContent(stored ?? emptySet(), knownTypes(schemaOf(extensions)), () => undefined)
      schemaOf(extensions).nodeFromJSON(content).check()
    } catch {
      return false
    }
    box = doc.createElement('div')
    box.className = `ddt-hf-live ddt-${editing.kind}`
    box.setAttribute('data-ddt-hf-live', editing.kind)
    box.setAttribute('data-ddt-page', String(editing.page + 1))
    box.style.position = 'absolute'
    rule = doc.createElement('div')
    rule.className = 'ddt-hf-rule'
    tag = doc.createElement('div')
    tag.className = 'ddt-hf-tag'
    tag.setAttribute('aria-hidden', 'true')
    layer.append(rule, tag, box)
    mini = new Editor({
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
      onUpdate: () => commit(),
    })
    return true
  }

  const unmount = (): void => {
    mini?.destroy()
    mini = null
    box?.remove()
    rule?.remove()
    tag?.remove()
    box = rule = tag = null
  }

  const setMode = (on: boolean): void => {
    root.classList.toggle('ddt-hf-editing', on)
    if (!on) root.removeAttribute('data-ddt-hf-editing')
    // The body is out of reach while a header is edited: no focus, no reading by a screen reader, no click.
    if ('inert' in body) (body as HTMLElement & { inert: boolean }).inert = on
  }

  function open(kind: HeaderFooterKind, page: number, at?: { x: number; y: number }): boolean {
    if (!host.canEdit()) return false
    const count = host.getPageCount()
    const target = Math.min(Math.max(0, Math.floor(Number.isFinite(page) ? page : 0)), count - 1)
    const slot = headerFooterSlotForPage(target, host.getLayout())
    if (current && current.kind === kind && current.slot === slot && current.page === target && mini) {
      focusAt(at)
      return true
    }
    const wasOpen = current !== null
    if (wasOpen) {
      // Another page or the other kind: the text is already in the document, so only the box moves.
      commit()
      unmount()
    } else {
      before = host.getSets() ? (JSON.parse(JSON.stringify(host.getSets())) as HeaderFooterJson) : undefined
    }
    const editing: HeaderFooterEditing = { kind, slot, page: target }
    current = editing
    if (!mount(editing)) {
      current = null
      if (wasOpen) setMode(false)
      return false
    }
    setMode(true)
    place()
    describe()
    setNumbers()
    focusAt(at)
    host.activeChanged()
    return true
  }

  function focusAt(at?: { x: number; y: number }): void {
    if (!mini) return
    // At the clicked place, else at the end. The focus is taken at once (Tiptap's `focus` waits for the next frame, and a key pressed in between would be lost).
    const pos = at ? mini.view.posAtCoords({ left: at.x, top: at.y }) : null
    mini.view.dispatch(mini.state.tr.setSelection(pos ? TextSelection.near(mini.state.doc.resolve(pos.pos)) : TextSelection.atEnd(mini.state.doc)))
    mini.view.focus()
  }

  function close(options: { record?: boolean; focusBody?: boolean } = {}): void {
    if (!current) return
    const recording = options.record !== false
    commit()
    current = null
    unmount()
    setMode(false)
    const after = host.getSets()
    if (recording && JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) host.record(before, after)
    before = undefined
    host.activeChanged()
    if (options.focusBody !== false) host.focusBody()
  }

  // ---- the mouse, the finger and the keyboard in the pages -----------------------------------------------

  const insideBox = (target: EventTarget | null): boolean => target instanceof Node && !!box && box.contains(target)

  const onDblClick = (event: MouseEvent): void => {
    if (!settings.doubleClickToEdit || !host.canEdit() || insideBox(event.target)) return
    const zone = zoneAt(event.clientX, event.clientY)
    if (!zone) return
    if (zone.kind === 'body') {
      if (!current) return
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
    if (!current || event.button !== 0 || insideBox(event.target)) return
    const zone = zoneAt(event.clientX, event.clientY)
    // A click in the dimmed body does not take the caret away from the box; a double click there closes it (onDblClick).
    event.preventDefault()
    if (zone && zone.kind !== 'body' && (zone.kind !== current.kind || zone.page !== current.page)) {
      open(zone.kind, zone.page, { x: event.clientX, y: event.clientY })
    } else if (zone && zone.kind === current.kind && zone.page === current.page) {
      focusAt()
    }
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
      if (!current) return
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
    editing: () => (current ? { ...current } : null),
    tiptap: () => mini,
    insertField(field) {
      if (!mini) return false
      return mini.chain().focus().insertContent({ type: field }).run()
    },
    sync() {
      if (!current) return
      const slot = headerFooterSlotForPage(Math.min(current.page, host.getPageCount() - 1), host.getLayout())
      const page = Math.min(current.page, host.getPageCount() - 1)
      if (slot !== current.slot || page !== current.page) {
        // The first page became different (or the same again): the box shows the other set of the same page.
        const kind = current.kind
        const keep = before
        commit()
        unmount()
        current = { kind, slot, page }
        before = keep
        if (!mount(current)) {
          current = null
          setMode(false)
          host.activeChanged()
          return
        }
        describe()
        focusAt()
        host.activeChanged()
      }
      setNumbers()
      place()
    },
    destroy() {
      root.removeEventListener('dblclick', onDblClick, true)
      root.removeEventListener('mousedown', onMouseDown, true)
      root.removeEventListener('pointerup', onPointerUp, true)
      current = null
      unmount()
      setMode(false)
    },
  }
}
