// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { createToolbar as createToolbarRaw, DEFAULT_FONTS, type Toolbar, type ToolbarOptions } from '../../src/toolbar/index.js'
import { registerToolbar, DocsDesignerTemplateElement } from '../../src/element/index.js'
import { CellSelection } from '@tiptap/pm/tables'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

let host: HTMLElement
let page: HTMLElement
let editor: DocumentEditor
let toolbar: Toolbar | undefined

/** The editor has been focused once (the formatting controls only wake up after that or a selection). */
const touch = (): void => {
  editor.tiptap.emit('focus', { editor: editor.tiptap, event: new FocusEvent('focus'), transaction: editor.tiptap.state.tr })
}
const createToolbar = (options: ToolbarOptions): Toolbar => {
  const created = createToolbarRaw(options)
  touch()
  created.update()
  return created
}

const paragraphDoc = {
  version: 'doc@1',
  layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.3 },
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }] },
} as const

beforeEach(() => {
  host = document.createElement('div')
  page = document.createElement('div')
  document.body.append(host, page)
  editor = createDocumentEditor({ element: page, value: paragraphDoc as never })
})
afterEach(() => {
  toolbar?.destroy()
  toolbar = undefined
  editor.destroy()
  host.remove()
  page.remove()
})

const button = (label: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const click = (el: Element): void => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}
const selectAll = (): void => {
  editor.tiptap.commands.selectAll()
}
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
const openMenu = (label: string): HTMLElement => {
  click(button(label))
  return host.querySelector<HTMLElement>(`.ddt-tb-panel:not([hidden])`)!
}
const menuItem = (panel: HTMLElement, text: string): HTMLButtonElement =>
  [...panel.querySelectorAll<HTMLButtonElement>('.ddt-tb-item')].find((b) => b.textContent?.trim() === text)!
/** The box of the font size control (a text field next to the button that opens the list of sizes). */
const sizeBox = (): HTMLInputElement => host.querySelector<HTMLInputElement>('input.ddt-tb-size')!
/** Opens "Insert table..." in the table menu, types the size when given, and presses its button. */
const insertFromForm = (rows?: number, cols?: number, max?: boolean): HTMLElement => {
  const panel = openMenu('Table')
  click(menuItem(panel, 'Insert table\u2026'))
  const [r, c] = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
  if (rows !== undefined) r!.value = String(rows)
  if (cols !== undefined) c!.value = String(cols)
  if (max !== false) click(panel.querySelector('.ddt-tb-submit')!)
  return panel
}

describe('createToolbar: structure', () => {
  it('renders a labelled toolbar with the default controls', () => {
    toolbar = createToolbar({ element: host, editor })
    const root = host.querySelector('.ddt-toolbar')!
    expect(root.getAttribute('role')).toBe('toolbar')
    for (const label of ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Align left', 'Center', 'Align right', 'Undo', 'Redo', 'Line spacing', 'Page margins', 'Font size', 'Font']) {
      expect(button(label), label).not.toBeNull()
    }
    expect(host.querySelectorAll('.ddt-toolbar svg.ddt-icon').length).toBeGreaterThan(10)
    // Own icons: no external image or font is requested.
    expect(host.innerHTML).not.toMatch(/<img|<link|src=|href=/)
  })

  it('shows only the requested items', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'separator', 'undo'] })
    expect(host.querySelectorAll('button.ddt-tb-btn').length).toBe(2)
    expect(host.querySelectorAll('.ddt-tb-sep').length).toBe(1)
  })

  it('translates labels', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold'], labels: { bold: 'Gras' } })
    expect(button('Gras')).not.toBeNull()
  })

  it('injects its styles once and removes them with the last toolbar', () => {
    const other = document.createElement('div')
    document.body.append(other)
    const second = createToolbar({ element: other, editor })
    toolbar = createToolbar({ element: host, editor })
    expect(document.head.querySelectorAll('style[data-ddt-toolbar]').length).toBe(1)
    second.destroy()
    expect(document.head.querySelector('style[data-ddt-toolbar]')).not.toBeNull()
    toolbar.destroy()
    toolbar.destroy() // idempotent
    expect(document.head.querySelector('style[data-ddt-toolbar]')).toBeNull()
    expect(host.querySelector('.ddt-toolbar')).toBeNull()
    other.remove()
  })

  it('does not load web fonts unless asked', () => {
    toolbar = createToolbar({ element: host, editor })
    expect(document.head.querySelector('link[data-ddt-fonts]')).toBeNull()
    toolbar.destroy()
    toolbar = createToolbar({ element: host, editor, webFonts: true })
    const link = document.head.querySelector<HTMLLinkElement>('link[data-ddt-fonts]')!
    expect(link.href).toContain('fonts.googleapis.com/css2?')
    expect(link.href).toContain('family=Open+Sans:wght@400;700')
    link.remove()
  })
})

describe('createToolbar: extending it', () => {
  it('shows your own fonts in your own group, and a font list you replaced', async () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['fontFamily'],
      fonts: [
        { label: 'Brand Sans', family: '"Brand Sans", sans-serif', source: 'custom', group: 'Brand' },
        { label: 'Plain', family: 'Plain, serif', source: 'custom' },
        ...DEFAULT_FONTS.filter((f) => f.label === 'Prompt'),
      ],
      fontGroupLabels: { Brand: 'Our fonts' },
    })
    const panel = openMenu('Font')
    const headings = [...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)
    expect(headings).toEqual(['Thai fonts', 'Our fonts'])
    const labels = [...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())
    // Fonts without a group come first (no heading), then the Thai group, then your own group.
    expect(labels).toEqual(['Default', 'Plain', 'Prompt', 'Brand Sans'])
    expect(labels).not.toContain('Arial')
    selectAll()
    click(menuItem(panel, 'Brand Sans'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily).toBe('"Brand Sans", sans-serif')
  })

  it('orders font groups as asked', () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['fontFamily'],
      fonts: [
        { label: 'A', family: 'A, serif', source: 'custom', group: 'one' },
        { label: 'B', family: 'B, serif', source: 'custom', group: 'two' },
      ],
      fontGroupOrder: ['two', 'one'],
    })
    const panel = openMenu('Font')
    expect([...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)).toEqual(['two', 'one'])
  })

  it('adds buttons of your own between the built-in ones, with a pressed state and a disabled state in view mode', async () => {
    const onClick = vi.fn()
    toolbar = createToolbar({
      element: host,
      editor,
      items: [
        'bold',
        'separator',
        { id: 'hello', label: 'Say hello', icon: '<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>', onClick, isActive: (e) => e.getValue().layout.lineHeight === 1.3 },
        { id: 'always', label: 'Always on', icon: 'AO', onClick: () => undefined, enabledInViewMode: true },
      ],
    })
    const hello = button('Say hello')
    expect(hello.getAttribute('data-ddt-item')).toBe('hello')
    expect(hello.querySelector('svg.ddt-icon')).not.toBeNull()
    expect(hello.getAttribute('aria-pressed')).toBe('true')
    click(hello)
    expect(onClick).toHaveBeenCalledWith(editor)
    editor.setEditable(false)
    toolbar.update()
    expect(hello.disabled).toBe(true)
    expect(button('Always on').disabled).toBe(false)
    expect(button('Always on').textContent).toContain('AO')
    await tick()
  })

  it('replaces built-in icons with your own markup and keeps the others', () => {
    toolbar = createToolbar({
      element: host,
      editor,
      items: ['bold', 'italic', 'fontSize'],
      icons: { bold: '<svg viewBox="0 0 24 24" data-mine="bold"><path d="M0 0h24v24H0z"/></svg>', chevronDown: '<svg viewBox="0 0 24 24" data-mine="chev"><path d="M0 0z"/></svg>' },
    })
    expect(button('Bold').querySelector('[data-mine="bold"]')).not.toBeNull()
    expect(button('Italic').querySelector('[data-mine]')).toBeNull()
    expect(button('Font size').querySelector('[data-mine="chev"]')).not.toBeNull()
  })

  it('writes the font size at the caret as a number, without a size icon', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
    const size = sizeBox()
    // The pt number is in a box of its own; the button only has the drop-down arrow: there is no "Aa" picture.
    expect(button('Font size').querySelectorAll('svg.ddt-icon').length).toBe(1)
    // Text without a size shows the default size.
    expect(size.value).toBe('16')
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(size.value).toBe('24')
  })
})

describe('createToolbar: clear formatting', () => {
  it('removes bold, italic, font and size from the selection and is disabled in view mode', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'italic', 'fontSize', 'clearFormat'] })
    selectAll()
    click(button('Bold'))
    click(button('Italic'))
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(JSON.stringify(editor.getValue())).toMatch(/"type":"bold"/)
    expect(JSON.stringify(editor.getValue())).toMatch(/"fontSize":24/)
    click(button('Clear formatting'))
    await tick()
    const after = JSON.stringify(editor.getValue())
    expect(after).not.toMatch(/"type":"(bold|italic|textStyle)"/)
    expect(after).toContain('Hello world')
    editor.setEditable(false)
    toolbar.update()
    expect(button('Clear formatting').disabled).toBe(true)
  })

  it('keeps a mark the editor holds for data it does not know (a hyperlink from another system), as Word keeps a link', async () => {
    const value = { ...paragraphDoc, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello', marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.com' } }] }] }] } }
    editor.setValue(value as never)
    toolbar = createToolbar({ element: host, editor, items: ['clearFormat'] })
    selectAll()
    click(button('Clear formatting'))
    await tick()
    const after = JSON.stringify(editor.getValue().content)
    expect(after).not.toContain('"bold"')
    expect(after).toContain('"link"')
    expect(after).toContain('https://example.com')
  })

  it('is part of the default toolbar, right after strikethrough', () => {
    toolbar = createToolbar({ element: host, editor })
    const labels = [...host.querySelectorAll('button.ddt-tb-btn')].map((b) => b.getAttribute('aria-label'))
    expect(labels.indexOf('Clear formatting')).toBe(labels.indexOf('Strikethrough') + 1)
  })
})

describe('createToolbar: text style', () => {
  it('toggles bold, italic, underline and strike on the selection and shows the pressed state', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    for (const [label, mark] of [['Bold', 'bold'], ['Italic', 'italic'], ['Underline', 'underline'], ['Strikethrough', 'strike']] as const) {
      click(button(label))
      await tick()
      expect(editor.tiptap.isActive(mark), mark).toBe(true)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('true')
      click(button(label))
      await tick()
      expect(editor.tiptap.isActive(mark), mark).toBe(false)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('false')
    }
  })

  it('aligns left, center, right and Thai distribution', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    for (const [label, align] of [['Center', 'center'], ['Align right', 'right'], ['Distribute (Thai justify)', 'justify'], ['Align left', null]] as const) {
      click(button(label))
      await tick()
      const first = editor.getValue().content.content?.[0]
      expect(first?.attrs?.textAlign ?? null, label).toBe(align)
      expect(button(label).getAttribute('aria-pressed'), label).toBe('true')
    }
  })

  it('undo and redo follow the history', async () => {
    toolbar = createToolbar({ element: host, editor })
    expect(button('Undo').disabled).toBe(true)
    selectAll()
    click(button('Bold'))
    await tick()
    expect(button('Undo').disabled).toBe(false)
    click(button('Undo'))
    await tick()
    expect(editor.tiptap.isActive('bold')).toBe(false)
    expect(button('Redo').disabled).toBe(false)
    click(button('Redo'))
    await tick()
    expect(editor.tiptap.isActive('bold')).toBe(true)
  })
})

describe('createToolbar: menus', () => {
  it('sets the font family from the font menu and shows it on the button', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    const panel = openMenu('Font')
    expect(panel.getAttribute('role')).toBe('menu')
    // Thai fonts come first, then international ones; every font is drawn in its own face.
    const headings = [...panel.querySelectorAll('.ddt-tb-heading')].map((h) => h.textContent)
    expect(headings).toEqual(['Thai fonts', 'International fonts'])
    click(menuItem(panel, 'Prompt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily).toBe('"Prompt", sans-serif')
    expect(button('Font').textContent).toContain('Prompt')
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
    // Back to the default.
    click(menuItem(openMenu('Font'), 'Default'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontFamily ?? null).toBeNull()
  })

  it('lists the requested Thai and international fonts', () => {
    toolbar = createToolbar({ element: host, editor })
    const names = [...openMenu('Font').querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())
    for (const name of [
      'Times New Roman', 'Arial', 'Calibri', 'Helvetica', 'Roboto', 'Inter', 'Open Sans', 'Lato', 'Quicksand',
      'TH Sarabun New', 'Angsana New', 'Cordia New', 'Prompt', 'Kanit', 'IBM Plex Sans Thai', 'Noto Sans Thai', 'Sarabun', 'Bai Jamjuree', 'Taviraj',
    ]) {
      expect(names, name).toContain(name)
    }
  })

  it('sets the font size', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize).toBe(24)
    expect(menuItem(openMenu('Font size'), '24 pt').getAttribute('aria-checked')).toBe('true')
  })

  it('sets the line spacing of the page', () => {
    toolbar = createToolbar({ element: host, editor })
    const panel = openMenu('Line spacing')
    click(menuItem(panel, '2'))
    expect(editor.getLayout().lineHeight).toBe(2)
  })

  it('sets the margins of the page', () => {
    toolbar = createToolbar({ element: host, editor })
    click(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)'))
    expect(editor.getLayout().marginsMm).toEqual({ top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 })
    expect(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)').getAttribute('aria-checked')).toBe('true')
  })

  it('chooses the paper and turns it from the page size menu', () => {
    toolbar = createToolbar({ element: host, editor })
    const labels = [...host.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label'))
    expect(labels.indexOf('Page size')).toBe(labels.indexOf('Page margins') - 1)
    click(menuItem(openMenu('Page size'), 'Letter (215.9 × 279.4 mm)'))
    click(menuItem(openMenu('Page size'), 'Landscape'))
    expect(editor.getLayout()).toMatchObject({ size: 'Letter', orientation: 'landscape' })
    const panel = openMenu('Page size')
    expect(menuItem(panel, 'Letter (215.9 × 279.4 mm)').getAttribute('aria-checked')).toBe('true')
    expect(menuItem(panel, 'Landscape').getAttribute('aria-checked')).toBe('true')
    click(menuItem(panel, 'A5 (148 × 210 mm)'))
    expect(editor.getLayout()).toMatchObject({ size: 'A5', orientation: 'landscape' })
  })

  it('takes a custom paper when a value is finished, not at every key', () => {
    toolbar = createToolbar({ element: host, editor })
    const panel = openMenu('Page size')
    click(menuItem(panel, 'Custom…'))
    const [width, height] = [...panel.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement]
    expect([width.value, height.value]).toEqual(['210', '297'])
    width.value = '3'
    width.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().size).toBe('A4')
    width.value = '350'
    width.dispatchEvent(new Event('change', { bubbles: true }))
    // Wider than tall: kept as that paper turned to landscape, so the orientation shown is right.
    expect(editor.getLayout()).toMatchObject({ size: 'custom', widthMm: 297, heightMm: 350, orientation: 'landscape' })
    height.value = '20'
    height.dispatchEvent(new Event('change', { bubbles: true }))
    expect(height.value).toBe('100')
    expect(editor.getLayout()).toMatchObject({ widthMm: 100, heightMm: 350, orientation: 'landscape' })
    // The menu with the fields is still open: the button closes it first.
    click(button('Page size'))
    click(menuItem(openMenu('Page size'), 'Portrait'))
    expect(editor.getLayout()).toMatchObject({ widthMm: 100, heightMm: 350, orientation: 'portrait' })
  })

  it('offers the papers of the host, with its own names', () => {
    toolbar = createToolbar({ element: host, editor, pageSizes: [{ label: 'B5', size: 'custom', widthMm: 176, heightMm: 250 }], labels: { pageSize: 'กระดาษ' } })
    click(menuItem(openMenu('กระดาษ'), 'B5 (176 × 250 mm)'))
    expect(editor.getLayout()).toMatchObject({ size: 'custom', widthMm: 176, heightMm: 250 })
    expect(menuItem(openMenu('กระดาษ'), 'B5 (176 × 250 mm)').getAttribute('aria-checked')).toBe('true')
  })

  it('closes a menu with Escape and with a press outside', () => {
    toolbar = createToolbar({ element: host, editor })
    openMenu('Font size')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
    openMenu('Font size')
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
  })
})

describe('createToolbar: view / edit', () => {
  it('switches the editor and disables the editing controls in view mode', async () => {
    toolbar = createToolbar({ element: host, editor })
    expect(button('Edit').getAttribute('aria-pressed')).toBe('true')
    click(button('View (read only)'))
    await tick()
    expect(editor.tiptap.isEditable).toBe(false)
    expect(button('View (read only)').getAttribute('aria-pressed')).toBe('true')
    expect(button('Bold').disabled).toBe(true)
    expect(button('Font').disabled).toBe(true)
    // The switch itself stays usable.
    expect(button('Edit').disabled).toBe(false)
    click(button('Edit'))
    await tick()
    expect(editor.tiptap.isEditable).toBe(true)
    expect(button('Bold').disabled).toBe(false)
  })

  it('hands the decision to onModeChange when it is given', () => {
    const onModeChange = vi.fn()
    toolbar = createToolbar({ element: host, editor, onModeChange })
    click(button('View (read only)'))
    expect(onModeChange).toHaveBeenCalledWith('view')
    expect(editor.tiptap.isEditable).toBe(true)
  })
})

describe('<docs-designer-template toolbar>', () => {
  afterEach(() => {
    registerToolbar(null)
  })

  it('ignores the attribute until a toolbar is registered, then shows it', () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.setAttribute('toolbar', '')
    document.body.append(el)
    expect(el.querySelector('.ddt-toolbar')).toBeNull()
    registerToolbar(createToolbar)
    expect(el.querySelector('.ddt-toolbar')).not.toBeNull()
    el.removeAttribute('toolbar')
    expect(el.querySelector('.ddt-toolbar')).toBeNull()
    el.remove()
  })

  it('takes the toolbar options from the toolbarOptions property and rebuilds when they change', () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    el.toolbarOptions = { items: ['bold'] }
    document.body.append(el)
    expect(el.querySelectorAll('.ddt-toolbar button').length).toBe(1)
    el.toolbarOptions = { items: ['bold', 'italic'] }
    expect(el.querySelectorAll('.ddt-toolbar button').length).toBe(2)
    expect(el.querySelectorAll('.ddt-toolbar').length).toBe(1)
    el.remove()
  })

  it('types the toolbarOptions property as the toolbar options (a misspelled key is a compile error)', () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbarOptions = { items: ['bold'], fontSizes: [12, 14] }
    // @ts-expect-error `item` is not a toolbar option (the key is `items`)
    el.toolbarOptions = { item: ['bold'] }
    // @ts-expect-error the element supplies `editor` itself
    el.toolbarOptions = { editor: null }
    el.toolbarOptions = null
    expect(el.toolbarOptions).toBeNull()
  })

  it('keeps the toolbar in step with the mode attribute and is removed with the element', async () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    document.body.append(el)
    const bold = el.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!
    // Formatting buttons wake up once the person has put the caret in the text.
    expect(bold.disabled).toBe(true)
    el.querySelector('.ProseMirror')!.dispatchEvent(new FocusEvent('focus'))
    await tick()
    expect(bold.disabled).toBe(false)
    el.mode = 'view'
    expect(bold.disabled).toBe(true)
    click(el.querySelector('button[aria-label="Edit"]')!)
    expect(el.mode).toBe('edit')
    await tick()
    expect(bold.disabled).toBe(false)
    el.remove()
    expect(document.head.querySelector('style[data-ddt-toolbar]')).toBeNull()
  })
})

describe('createToolbar: page numbers button', () => {
  const numbers = (): number => page.querySelectorAll('.ddt-pagenum').length
  // Since 0.30.0 the default bar has the switch in the Header & footer menu; the separate button is the item `pageNumbers`, still there when it is listed.
  const BUTTON = ['pageNumbers' as const]

  it('is not in the default toolbar any more, and the item still makes the separate button where it is listed', () => {
    toolbar = createToolbar({ element: host, editor })
    expect(host.querySelector('button.ddt-tb-btn[aria-label="Page numbers"]')).toBeNull()
    toolbar.destroy()
    toolbar = createToolbar({ element: host, editor, items: ['margins', 'pageNumbers'] })
    const labels = [...host.querySelectorAll('button.ddt-tb-btn')].map((b) => b.getAttribute('aria-label'))
    expect(labels.indexOf('Page numbers')).toBe(labels.indexOf('Page margins') + 1)
  })

  it('is an entry of the Header & footer menu: it switches the page numbers and shows the state', () => {
    toolbar = createToolbar({ element: host, editor })
    expect(numbers()).toBe(0)
    click(menuItem(openMenu('Header & footer'), 'Page numbers'))
    expect(numbers()).toBeGreaterThan(0)
    expect(editor.getShowPageNumbers()).toBe(true)
    const entry = menuItem(openMenu('Header & footer'), 'Page numbers')
    expect(entry.getAttribute('aria-checked')).toBe('true')
    click(entry)
    expect(numbers()).toBe(0)
  })

  it('with a footer the entry puts the page number field into the footer, once, and the old number is not drawn next to it', () => {
    editor.setShowPageNumbers(true)
    editor.setHeaderFooter({ footer: { default: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Report' }] }] } } })
    toolbar = createToolbar({ element: host, editor })
    expect(numbers()).toBe(0)
    click(menuItem(openMenu('Header & footer'), 'Page number in footer'))
    const field = (): number => JSON.stringify(editor.getHeaderFooter()).split('"pageNumber"').length - 1
    expect(editor.getHeaderFooterEditing()?.kind).toBe('footer')
    expect(field()).toBe(1)
    click(menuItem(openMenu('Header & footer'), 'Page number in footer'))
    expect(field()).toBe(1)
    expect(numbers()).toBe(0)
  })

  it('where the feature is off the default bar keeps the separate button', () => {
    editor.destroy()
    editor = createDocumentEditor({ element: page, value: paragraphDoc as never, headerFooter: false })
    toolbar = createToolbar({ element: host, editor })
    expect(button('Page numbers')).toBeTruthy()
    click(button('Page numbers'))
    expect(numbers()).toBeGreaterThan(0)
  })

  it('switches the page numbers on and off, shows the pressed state and keeps the document', async () => {
    toolbar = createToolbar({ element: host, editor, items: BUTTON })
    const toggle = button('Page numbers')
    expect(numbers()).toBe(0)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    click(toggle)
    expect(numbers()).toBeGreaterThan(0)
    expect(page.querySelector('.ddt-pagenum')!.textContent).toMatch(/^1 \/ \d+$/)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(editor.getShowPageNumbers()).toBe(true)
    click(toggle)
    expect(numbers()).toBe(0)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(JSON.stringify(editor.getValue())).toContain('Hello world')
    await tick()
  })

  it('starts pressed when the editor was created with page numbers on, and follows setShowPageNumbers from outside', () => {
    editor.destroy()
    editor = createDocumentEditor({ element: page, value: paragraphDoc as never, showPageNumbers: true })
    toolbar = createToolbar({ element: host, editor, items: BUTTON })
    expect(button('Page numbers').getAttribute('aria-pressed')).toBe('true')
    click(button('Page numbers'))
    expect(numbers()).toBe(0)
    editor.setShowPageNumbers(true)
    toolbar.update()
    expect(button('Page numbers').getAttribute('aria-pressed')).toBe('true')
    expect(numbers()).toBeGreaterThan(0)
  })

  it('stays usable in view mode (it does not edit the document) and can be translated', () => {
    toolbar = createToolbar({ element: host, editor, items: BUTTON, labels: { pageNumbers: 'Numbers' } })
    editor.setEditable(false)
    toolbar.update()
    expect(button('Numbers').disabled).toBe(false)
    click(button('Numbers'))
    expect(numbers()).toBeGreaterThan(0)
  })

  it('updates the print rule too, so printed pages follow the button', () => {
    toolbar = createToolbar({ element: host, editor, items: BUTTON })
    const rule = (): string => document.head.querySelector('style[data-ddt-print]')?.textContent ?? ''
    const before = rule()
    click(button('Page numbers'))
    expect(rule()).not.toBe(before)
    click(button('Page numbers'))
    expect(rule()).toBe(before)
  })

  it('fires onShowPageNumbersChange only when the setting really changes', () => {
    const changes: boolean[] = []
    editor.destroy()
    editor = createDocumentEditor({ element: page, value: paragraphDoc as never, onShowPageNumbersChange: (show) => changes.push(show) })
    editor.setShowPageNumbers(false)
    editor.setShowPageNumbers(true)
    editor.setShowPageNumbers(true)
    editor.setShowPageNumbers(false)
    expect(changes).toEqual([true, false])
  })

  it('in the web component the button keeps the show-page-numbers attribute and property in step, both ways', () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    el.toolbarOptions = { items: ['pageNumbers'] }
    document.body.append(el)
    const toggle = el.querySelector<HTMLButtonElement>('button[aria-label="Page numbers"]')!
    expect(el.hasAttribute('show-page-numbers')).toBe(false)
    click(toggle)
    expect(el.showPageNumbers).toBe(true)
    expect(el.hasAttribute('show-page-numbers')).toBe(true)
    expect(el.querySelectorAll('.ddt-pagenum').length).toBeGreaterThan(0)
    const inner = el.querySelector('.ProseMirror')
    el.setAttribute('show-page-numbers', 'false')
    expect(el.showPageNumbers).toBe(false)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    el.setShowPageNumbers(true)
    expect(el.getShowPageNumbers()).toBe(true)
    expect(el.hasAttribute('show-page-numbers')).toBe(true)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    // The editor is not rebuilt any more: the same page element stays.
    expect(el.querySelector('.ProseMirror')).toBe(inner)
    expect(el.querySelector('button[aria-label="Page numbers"]')).toBe(toggle)
    el.remove()
    registerToolbar(null)
  })
})

describe('createToolbar: spell checking', () => {
  const area = (): HTMLElement => page.querySelector<HTMLElement>('.ProseMirror')!

  it('has no button in the default toolbar (removed in 0.5.0) and is off by default', () => {
    toolbar = createToolbar({ element: host, editor })
    expect(host.querySelector('button[aria-label="Spell check"]')).toBeNull()
    expect(area().getAttribute('spellcheck')).toBe('false')
    expect(area().getAttribute('autocorrect')).toBe('off')
    editor.setSpellcheck(true)
    expect(area().getAttribute('spellcheck')).toBe('true')
    expect(area().hasAttribute('autocorrect')).toBe(false)
  })

  it('fires onSpellcheckChange only when the setting really changes', () => {
    const changes: boolean[] = []
    editor.destroy()
    editor = createDocumentEditor({ element: page, value: paragraphDoc as never, onSpellcheckChange: (on) => changes.push(on) })
    editor.setSpellcheck(false)
    editor.setSpellcheck(true)
    editor.setSpellcheck(true)
    editor.setSpellcheck(false)
    expect(changes).toEqual([true, false])
  })

  it('in the web component the spell-check attribute and property stay in step, without rebuilding the editor', () => {
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    document.body.append(el)
    const inner = el.querySelector('.ProseMirror')!
    expect(el.hasAttribute('spell-check')).toBe(false)
    expect(inner.getAttribute('spellcheck')).toBe('false')
    el.setSpellcheck(true)
    expect(el.spellCheck).toBe(true)
    expect(el.hasAttribute('spell-check')).toBe(true)
    expect(inner.getAttribute('spellcheck')).toBe('true')
    el.setAttribute('spell-check', 'false')
    expect(el.getSpellcheck()).toBe(false)
    expect(inner.getAttribute('spellcheck')).toBe('false')
    expect(el.querySelector('.ProseMirror')).toBe(inner)
    el.remove()
    // An element that starts with the attribute begins with spell checking on.
    const on = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    on.setAttribute('spell-check', '')
    document.body.append(on)
    expect(on.querySelector('.ProseMirror')!.getAttribute('spellcheck')).toBe('true')
    on.remove()
  })
})

describe('createToolbar: word-processor behaviour', () => {
  const twoSizes = {
    version: 'doc@1',
    layout: { size: 'A4', marginsMm: { top: 20, right: 20, bottom: 20, left: 20 }, lineHeight: 1.15 },
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'big', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: 24 } }] },
            { type: 'text', text: ' plain' },
          ],
        },
        { type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: 'second' }] },
      ],
    },
  } as const

  it('keeps the formatting controls disabled until the person focuses or selects text', async () => {
    toolbar = createToolbarRaw({ element: host, editor, items: ['bold', 'fontSize', 'undo'] })
    expect(button('Bold').disabled).toBe(true)
    expect(button('Font size').disabled).toBe(true)
    selectAll()
    await tick()
    expect(button('Bold').disabled).toBe(false)
    expect(button('Font size').disabled).toBe(false)
  })

  it('shows "mixed" for bold on partly bold text and a Mixed sizes read-out for several sizes', async () => {
    editor.setValue(twoSizes as never)
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'fontSize'] })
    editor.tiptap.commands.setTextSelection({ from: 1, to: 9 })
    toolbar.update()
    expect(button('Bold').getAttribute('aria-pressed')).toBe('mixed')
    expect(sizeBox().value).toBe('')
    expect(sizeBox().title).toBe('Font size (Mixed sizes)')
    const panel = openMenu('Font size')
    expect(menuItem(panel, 'Mixed sizes').disabled).toBe(true)
    click(menuItem(panel, '20 pt'))
    await tick()
    expect(sizeBox().value).toBe('20')
  })

  describe('the font size box', () => {
    const type = (value: string, key: string | null = 'Enter'): void => {
      const box = sizeBox()
      box.focus()
      box.value = value
      if (key) box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }
    const sizeAtCaret = (): unknown => editor.tiptap.getAttributes('textStyle').fontSize

    it('applies a typed size on Enter (a comma or "pt" is fine), cut to 1..72, and typing the default size removes the size', async () => {
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
      selectAll()
      type('30')
      await tick()
      expect(sizeAtCaret()).toBe(30)
      expect(sizeBox().value).toBe('30')
      type('10,5 pt')
      await tick()
      expect(sizeAtCaret()).toBe(10.5)
      type('500')
      await tick()
      expect(sizeAtCaret()).toBe(72)
      expect(sizeBox().value).toBe('72')
      type('0.4')
      await tick()
      expect(sizeAtCaret()).toBe(1)
      type('16')
      await tick()
      expect(sizeAtCaret() ?? null).toBeNull()
    })

    it('ignores what is not a size and puts the real size back; Escape does the same', async () => {
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
      selectAll()
      type('24')
      await tick()
      for (const bad of ['abc', '-5', '', '1e3', '12.5.5']) {
        type(bad)
        await tick()
        expect(sizeAtCaret(), bad).toBe(24)
        expect(sizeBox().value, bad).toBe('24')
      }
      type('40', 'Escape')
      expect(sizeBox().value).toBe('24')
      expect(sizeAtCaret()).toBe(24)
    })

    it('applies a typed size when the box is left too, but not when it was not changed', async () => {
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
      selectAll()
      type('18', null)
      sizeBox().blur()
      await tick()
      expect(sizeAtCaret()).toBe(18)
      const before = JSON.stringify(editor.getValue())
      sizeBox().focus()
      sizeBox().blur()
      await tick()
      expect(JSON.stringify(editor.getValue())).toBe(before)
    })

    it('is empty with a dash for several sizes, does not overwrite a size that is being typed, and fontSizeRange changes the limits (kept inside 1..400)', async () => {
      editor.setValue(twoSizes as never)
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
      editor.tiptap.commands.setTextSelection({ from: 1, to: 9 })
      toolbar.update()
      expect(sizeBox().value).toBe('')
      expect(sizeBox().placeholder).toBe('\u2013')
      sizeBox().focus()
      sizeBox().value = '3'
      toolbar.update()
      expect(sizeBox().value).toBe('3')
      toolbar.destroy()
      editor.tiptap.commands.setTextSelection({ from: 1, to: 9 })
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'], fontSizeRange: { min: 6, max: 1000 } })
      type('2')
      await tick()
      expect(sizeAtCaret()).toBe(6)
      type('999')
      await tick()
      expect(sizeAtCaret()).toBe(400)
    })

    it('is disabled when the editor is, and the arrow button still opens the list', () => {
      toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
      expect(sizeBox().disabled).toBe(false)
      editor.tiptap.setEditable(false)
      toolbar.update()
      expect(sizeBox().disabled).toBe(true)
      editor.tiptap.setEditable(true)
      toolbar.update()
      selectAll()
      expect(openMenu('Font size')).toBeTruthy()
    })
  })

  it('treats 16 pt as the default: choosing it removes the size instead of storing it', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize).toBe(24)
    click(menuItem(openMenu('Font size'), '16 pt'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').fontSize ?? null).toBeNull()
    expect(menuItem(openMenu('Font size'), '16 pt').getAttribute('aria-checked')).toBe('true')
    expect([...host.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())).toEqual(['5 pt', '6 pt', '7 pt', '8 pt', '9 pt', '10 pt', '11 pt', '12 pt', '14 pt', '16 pt', '18 pt', '20 pt', '22 pt', '24 pt', '26 pt', '28 pt', '36 pt', '48 pt', '72 pt'])
  })

  it('presses no alignment button when the selection has different alignments', async () => {
    editor.setValue(twoSizes as never)
    toolbar = createToolbar({ element: host, editor, items: ['alignLeft', 'alignCenter'] })
    selectAll()
    toolbar.update()
    expect(button('Align left').getAttribute('aria-pressed')).toBe('false')
    expect(button('Center').getAttribute('aria-pressed')).toBe('false')
  })

  it('shows the keyboard shortcut in the tooltip', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'undo'] })
    expect(button('Bold').title).toMatch(/^Bold · (⌘|Ctrl\+)B$/)
    expect(button('Undo').title).toMatch(/^Undo \((⌘|Ctrl\+)Z\)$/)
  })

  it('moves between the buttons with the arrow keys, Home and End', () => {
    toolbar = createToolbar({ element: host, editor, items: ['bold', 'italic', 'underline'] })
    const key = (el: Element, k: string): void => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
    }
    button('Bold').focus()
    key(button('Bold'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Italic'))
    key(button('Italic'), 'End')
    expect(document.activeElement).toBe(button('Underline'))
    key(button('Underline'), 'ArrowRight')
    expect(document.activeElement).toBe(button('Bold'))
    key(button('Bold'), 'ArrowLeft')
    expect(document.activeElement).toBe(button('Underline'))
  })
})

describe('createToolbar: margins and line spacing like a word processor', () => {
  it('offers the five margin presets with their own side values', () => {
    toolbar = createToolbar({ element: host, editor, items: ['margins'] })
    const panel = openMenu('Page margins')
    const labels = [...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())
    expect(labels).toEqual(['Normal (25.4 mm)', 'Narrow (12.7 mm)', 'Moderate (25.4 / 19.05 mm)', 'Wide (25.4 / 50.8 mm)', 'Office 2003 (25.4 / 31.75 mm)', 'Custom…'])
    click(menuItem(panel, 'Moderate (25.4 / 19.05 mm)'))
    expect(editor.getLayout().marginsMm).toEqual({ top: 25.4, right: 19.05, bottom: 25.4, left: 19.05 })
  })

  it('marks Custom when the margins match no preset, and its fields change the margins', () => {
    toolbar = createToolbar({ element: host, editor, items: ['margins'] })
    const panel = openMenu('Page margins')
    const custom = menuItem(panel, 'Custom…')
    expect(custom.getAttribute('aria-checked')).toBe('true') // the sample page has 20 mm margins
    click(custom)
    const fields = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
    expect(fields.length).toBe(4)
    fields[0]!.value = '30.5'
    fields[0]!.dispatchEvent(new Event('input', { bubbles: true }))
    fields[3]!.value = '999'
    fields[3]!.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().marginsMm.top).toBe(30.5)
    expect(editor.getLayout().marginsMm.left).toBe(60) // clamped to 5..60 mm
  })

  it('has the line spacings 1, 1.15, 1.5, 2 and a Custom field that takes 0.8 to 3', () => {
    toolbar = createToolbar({ element: host, editor, items: ['lineSpacing'] })
    const panel = openMenu('Line spacing')
    expect([...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent!.trim())).toEqual(['1', '1.15', '1.5', '2', 'Custom…', 'Prevent single lines at page breaks'])
    click(menuItem(panel, 'Custom…'))
    const input = panel.querySelector<HTMLInputElement>('.ddt-tb-field input')!
    input.value = '1.75'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().lineHeight).toBe(1.75)
    input.value = '9'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(editor.getLayout().lineHeight).toBe(3)
  })
})

describe('createToolbar: blocks, lists, colour, indent and tables', () => {
  const blockDoc = {
    ...paragraphDoc,
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'one' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'two' }] },
      ],
    },
  } as const
  const types = (): string[] => (editor.tiptap.getJSON().content ?? []).map((n) => n.type ?? '')

  // A text selection over everything (Tiptap's own list toggle does not switch a list off under a select-all selection).
  const selectText = (): void => {
    editor.tiptap.commands.setTextSelection({ from: 1, to: editor.tiptap.state.doc.content.size - 1 })
  }

  beforeEach(() => {
    editor.setValue(blockDoc as never)
  })

  it('has a button or menu for every one of them in the default toolbar', () => {
    toolbar = createToolbar({ element: host, editor })
    for (const label of ['Text style', 'Text color', 'Inline code', 'Bullet list', 'Numbered list', 'Decrease indent', 'Increase indent', 'Block quote', 'Horizontal line', 'Table']) {
      expect(button(label), label).not.toBeNull()
    }
  })

  it('sets and clears a heading from the text style menu and shows the level at the caret', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    expect(button('Text style').textContent).toContain('Paragraph')
    const panel = openMenu('Text style')
    expect([...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())).toEqual([
      'Paragraph', 'Heading 1', 'Heading 2', 'Heading 3', 'Heading 4', 'Heading 5', 'Heading 6',
    ])
    click(menuItem(panel, 'Heading 3'))
    await tick()
    expect(editor.tiptap.getJSON().content?.[0]).toMatchObject({ type: 'heading', attrs: { level: 3 } })
    expect(button('Text style').textContent).toContain('Heading 3')
    click(menuItem(openMenu('Text style'), 'Paragraph'))
    await tick()
    expect(types()).toEqual(['paragraph', 'paragraph'])
  })

  it('toggles bullet list, numbered list, block quote and inline code and shows them as pressed', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectText()
    click(button('Bullet list'))
    await tick()
    expect(types()).toEqual(['bulletList'])
    expect(button('Bullet list').getAttribute('aria-pressed')).toBe('true')
    click(button('Numbered list'))
    await tick()
    expect(types()).toEqual(['orderedList'])
    selectText()
    click(button('Numbered list'))
    await tick()
    expect(types()).toEqual(['paragraph', 'paragraph'])
    selectText()
    click(button('Block quote'))
    await tick()
    expect(types()).toEqual(['blockquote'])
    expect(button('Block quote').getAttribute('aria-pressed')).toBe('true')
    selectText()
    click(button('Block quote'))
    await tick()
    selectText()
    click(button('Inline code'))
    await tick()
    expect(JSON.stringify(editor.tiptap.getJSON())).toContain('"type":"code"')
    expect(button('Inline code').getAttribute('aria-pressed')).toBe('true')
  })

  it('inserts a horizontal line', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    click(button('Horizontal line'))
    await tick()
    expect(types()).toContain('horizontalRule')
  })

  it('sets a text colour from the menu, shows it under the A and removes it with Default', async () => {
    toolbar = createToolbar({ element: host, editor })
    selectText()
    click(menuItem(openMenu('Text color'), 'Red'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').color).toBe('#d93025')
    expect(button('Text color').style.getPropertyValue('--ddt-tb-color')).toBe('#d93025')
    click(menuItem(openMenu('Text color'), 'Default'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').color ?? null).toBeNull()
    expect(button('Text color').style.getPropertyValue('--ddt-tb-color')).toBe('')
  })

  it('takes the colours from the colors option', async () => {
    toolbar = createToolbar({ element: host, editor, colors: [{ label: 'Brand', value: '#123456' }] })
    selectText()
    const panel = openMenu('Text color')
    expect([...panel.querySelectorAll('.ddt-tb-item')].map((b) => b.textContent?.trim())).toEqual(['Default', 'Brand'])
    click(menuItem(panel, 'Brand'))
    await tick()
    expect(editor.tiptap.getAttributes('textStyle').color).toBe('#123456')
  })

  it('indents a paragraph by the indent step and back, and moves a list item one level', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    click(button('Increase indent'))
    await tick()
    expect(editor.tiptap.getJSON().content?.[0]?.attrs?.indentLeftMm).toBeGreaterThan(0)
    click(button('Decrease indent'))
    await tick()
    expect(editor.tiptap.getJSON().content?.[0]?.attrs?.indentLeftMm ?? null).toBeNull()
    // In a list the same buttons sink and lift the item (the first item cannot sink, the second can).
    selectText()
    click(button('Bullet list'))
    editor.tiptap.commands.setTextSelection(editor.tiptap.state.doc.content.size - 2)
    click(button('Increase indent'))
    await tick()
    expect(JSON.stringify(editor.tiptap.getJSON())).toContain('"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph"')
    expect((JSON.stringify(editor.tiptap.getJSON()).match(/"type":"bulletList"/g) ?? []).length).toBe(2)
    click(button('Decrease indent'))
    await tick()
    expect((JSON.stringify(editor.tiptap.getJSON()).match(/"type":"bulletList"/g) ?? []).length).toBe(1)
  })

  it('inserts a table and edits it from the table menu; the entries need a table', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    let panel = openMenu('Table')
    expect(menuItem(panel, 'Add row below').disabled).toBe(true)
    expect(menuItem(panel, 'Delete table').disabled).toBe(true)
    click(button('Table')) // close it: insertFromForm opens the menu itself
    insertFromForm()
    await tick()
    const table = (): { content: { content: unknown[] }[] } => editor.tiptap.getJSON().content!.find((n) => n.type === 'table') as never
    expect(table().content.length).toBe(3)
    expect(table().content[0]!.content.length).toBe(3)
    expect(editor.tiptap.isActive('table')).toBe(true)
    expect(button('Table').getAttribute('aria-pressed')).toBe('true')
    panel = openMenu('Table')
    // a table may stand in a cell of this one (depth 2), so the entry stays on
    expect(menuItem(panel, 'Insert table\u2026').disabled).toBe(false)
    click(menuItem(panel, 'Add row below'))
    await tick()
    expect(table().content.length).toBe(4)
    click(menuItem(openMenu('Table'), 'Add column to the right'))
    await tick()
    expect(table().content[0]!.content.length).toBe(4)
    click(menuItem(openMenu('Table'), 'Delete table'))
    await tick()
    expect(types()).not.toContain('table')
  })

  it('puts a table in a cell (a table in a table, a paragraph under it) and stops at the depth limit', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    insertFromForm()
    await tick()
    insertFromForm()
    await tick()
    const json = JSON.stringify(editor.tiptap.getJSON())
    expect((json.match(/"type":"table"/g) ?? []).length).toBe(2)
    // an empty cell: the table takes the place of its empty paragraph and a paragraph is left below it
    const outer = editor.tiptap.getJSON().content!.find((n) => n.type === 'table')!
    expect(outer.content![0]!.content![0]!.content!.map((n) => n.type)).toEqual(['table', 'paragraph'])
    // the caret is in a table inside a table: the default depth of 2 is used up
    const panel = openMenu('Table')
    expect(menuItem(panel, 'Insert table\u2026').disabled).toBe(true)
    click(menuItem(panel, 'Add row below'))
    await tick()
    expect((JSON.stringify(editor.tiptap.getJSON()).match(/"type":"tableRow"/g) ?? []).length).toBe(7)
    toolbar.destroy()
    toolbar = createToolbar({ element: host, editor, tableMaxDepth: 3 })
    expect(menuItem(openMenu('Table'), 'Insert table\u2026').disabled).toBe(false)
    toolbar.destroy()
    toolbar = createToolbar({ element: host, editor, tableMaxDepth: 1 })
    expect(menuItem(openMenu('Table'), 'Insert table\u2026').disabled).toBe(true)
  })

  it('"Insert table..." opens fields for the rows and columns (the tableSize option is what they show first) and inserts what is typed', async () => {
    toolbar = createToolbar({ element: host, editor, tableSize: { rows: 5, cols: 4, headerRow: false } })
    editor.tiptap.commands.setTextSelection(2)
    const panel = openMenu('Table')
    click(menuItem(panel, 'Insert table\u2026'))
    // the panel now holds the form (the entries of the menu are gone), with the default size filled in
    expect(panel.querySelector('.ddt-tb-item')).toBeNull()
    const [rows, cols] = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
    expect([rows!.value, cols!.value]).toEqual(['5', '4'])
    expect(panel.textContent).toContain('Rows (1 \u2013 20)')
    expect(panel.textContent).toContain('Columns (1 \u2013 20)')
    rows!.value = '2'
    cols!.value = '7'
    cols!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await tick()
    const t = editor.tiptap.getJSON().content!.find((n) => n.type === 'table')!
    expect(t.content!.length).toBe(2)
    expect(t.content![0]!.content!.length).toBe(7)
    expect(t.content![0]!.content![0]!.type).toBe('tableCell') // headerRow false of tableSize is kept
    expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
  })

  it('the form of "Insert table..." cuts bigger numbers to 20 x 20, ignores an empty field, and tableMaxSize changes the limits (rows up to 100, columns up to 20)', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    let panel = insertFromForm(999, 0, false)
    const [rows, cols] = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
    expect([rows!.max, cols!.max]).toEqual(['20', '20'])
    rows!.value = ''
    click(panel.querySelector('.ddt-tb-submit')!)
    await tick()
    expect(editor.tiptap.getJSON().content!.some((n) => n.type === 'table')).toBe(false)
    rows!.value = '999'
    cols!.value = '0'
    click(panel.querySelector('.ddt-tb-submit')!)
    await tick()
    const t = editor.tiptap.getJSON().content!.find((n) => n.type === 'table')!
    expect([t.content!.length, t.content![0]!.content!.length]).toEqual([20, 1])
    toolbar.destroy()
    editor.tiptap.commands.undo()
    toolbar = createToolbar({ element: host, editor, tableMaxSize: { rows: 60, cols: 99 } })
    panel = insertFromForm(80, 30, false)
    const [r2, c2] = [...panel.querySelectorAll<HTMLInputElement>('.ddt-tb-field input')]
    expect([r2!.max, c2!.max]).toEqual(['60', '20']) // columns never go past what code can make (20)
    expect(panel.textContent).toContain('Rows (1 \u2013 60)')
    click(panel.querySelector('.ddt-tb-submit')!)
    await tick()
    const t2 = editor.tiptap.getJSON().content!.find((n) => n.type === 'table')!
    expect([t2.content!.length, t2.content![0]!.content!.length]).toEqual([60, 20])
  })

  it('labels may use {rows} and {cols} in "Insert table", and tableRows, tableColumns and tableInsert are translated', () => {
    toolbar = createToolbar({ element: host, editor, tableSize: { rows: 2, cols: 6 }, labels: { insertTable: 'Tabelle {cols}x{rows}', tableRows: 'Zeilen', tableColumns: 'Spalten', tableInsert: 'Einf\u00fcgen' } })
    const panel = openMenu('Table')
    click(menuItem(panel, 'Tabelle 6x2'))
    expect(panel.textContent).toContain('Zeilen')
    expect(panel.textContent).toContain('Spalten')
    expect(panel.querySelector('.ddt-tb-submit')!.textContent).toBe('Einf\u00fcgen')
  })

  describe('the size grid of the table menu', () => {
    const CELL = 10
    /** jsdom has no layout: the grid gets a box of 10 x 10 px cells that follows its own columns and rows. */
    const gridOf = (panel: HTMLElement): HTMLElement => {
      const grid = panel.querySelector<HTMLElement>('.ddt-tb-picker-grid')!
      grid.getBoundingClientRect = () => {
        const cols = Number(grid.style.getPropertyValue('--ddt-tb-picker-cols'))
        return { left: 0, top: 0, right: cols * CELL, bottom: (grid.children.length / cols) * CELL, width: cols * CELL, height: (grid.children.length / cols) * CELL, x: 0, y: 0, toJSON: () => ({}) }
      }
      return grid
    }
    const pointer = (grid: HTMLElement, type: string, row: number, col: number): void => {
      grid.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: (col - 0.5) * CELL, clientY: (row - 0.5) * CELL }))
    }
    const columns = (grid: HTMLElement): number => Number(grid.style.getPropertyValue('--ddt-tb-picker-cols'))
    const rowsOf = (grid: HTMLElement): number => grid.children.length / columns(grid)
    const readout = (panel: HTMLElement): string => panel.querySelector('.ddt-tb-picker-label')!.textContent!
    const lit = (grid: HTMLElement): number => grid.querySelectorAll('.ddt-tb-picker-on').length
    const tablesIn = (): { type: string; content?: { content?: unknown[] }[] }[] => editor.tiptap.getJSON().content!.filter((n) => n.type === 'table') as never

    it('shows 8 x 8 cells at the top of the menu, above "Insert table...", and the name of the grid until a cell is chosen', () => {
      toolbar = createToolbar({ element: host, editor })
      editor.tiptap.commands.setTextSelection(2)
      const panel = openMenu('Table')
      const grid = gridOf(panel)
      expect(panel.firstElementChild!.className).toBe('ddt-tb-picker')
      expect(columns(grid)).toBe(8)
      expect(rowsOf(grid)).toBe(8)
      expect(grid.getAttribute('aria-label')).toBe('Choose the size of the table')
      expect(readout(panel)).toBe('Choose the size of the table')
      expect(panel.classList.contains('ddt-tb-panel-tall')).toBe(true)
      expect(menuItem(panel, 'Insert table\u2026')).toBeTruthy()
    })

    it('lights the cells from the corner to the cell under the pointer, shows the size, and inserts it on the press and release', async () => {
      toolbar = createToolbar({ element: host, editor, tableSize: { rows: 3, cols: 3, headerRow: false } })
      editor.tiptap.commands.setTextSelection(2)
      const panel = openMenu('Table')
      const grid = gridOf(panel)
      pointer(grid, 'pointermove', 2, 4)
      expect(readout(panel)).toBe('2 × 4')
      expect(lit(grid)).toBe(8)
      pointer(grid, 'pointermove', 1, 1)
      expect(readout(panel)).toBe('1 × 1')
      expect(lit(grid)).toBe(1)
      grid.dispatchEvent(new MouseEvent('pointerleave'))
      expect(lit(grid)).toBe(0)
      expect(readout(panel)).toBe('Choose the size of the table')
      pointer(grid, 'pointerdown', 4, 6)
      pointer(grid, 'pointerup', 4, 6)
      await tick()
      const t = tablesIn()[0]!
      expect(t.content!.length).toBe(4)
      expect(t.content![0]!.content!.length).toBe(6)
      expect((t.content![0]!.content![0] as { type: string }).type).toBe('tableCell') // headerRow false of tableSize is kept
      expect(host.querySelector('.ddt-tb-panel:not([hidden])')).toBeNull()
    })

    it('a press and drag chooses the cell where the finger lets go, and a release far outside the grid cancels', async () => {
      toolbar = createToolbar({ element: host, editor })
      editor.tiptap.commands.setTextSelection(2)
      let grid = gridOf(openMenu('Table'))
      pointer(grid, 'pointerdown', 1, 1)
      pointer(grid, 'pointermove', 3, 3)
      pointer(grid, 'pointermove', 5, 2)
      pointer(grid, 'pointerup', 5, 2)
      await tick()
      expect(tablesIn().length).toBe(1)
      expect(tablesIn()[0]!.content!.length).toBe(5)
      expect(tablesIn()[0]!.content![0]!.content!.length).toBe(2)
      editor.tiptap.commands.undo()
      await tick()
      grid = gridOf(openMenu('Table'))
      pointer(grid, 'pointerdown', 2, 2)
      pointer(grid, 'pointermove', 3, 30) // three cells beyond the right edge
      expect(lit(grid)).toBe(0)
      pointer(grid, 'pointerup', 3, 30)
      await tick()
      expect(tablesIn().length).toBe(0)
    })

    it('does not grow by default (a fixed 8 x 8 grid), and grows by a row or a column on the last one when tablePicker gives a larger maximum, starting small again at the next opening', async () => {
      toolbar = createToolbar({ element: host, editor })
      editor.tiptap.commands.setTextSelection(2)
      let grid = gridOf(openMenu('Table'))
      pointer(grid, 'pointermove', 8, 8)
      pointer(grid, 'pointermove', 8, 8)
      expect([rowsOf(grid), columns(grid)]).toEqual([8, 8])
      toolbar.destroy()
      toolbar = createToolbar({ element: host, editor, tablePicker: { maxRows: 15, maxCols: 15 } })
      let panel = openMenu('Table')
      grid = gridOf(panel)
      pointer(grid, 'pointermove', 8, 8)
      expect([rowsOf(grid), columns(grid)]).toEqual([9, 9])
      pointer(grid, 'pointermove', 9, 9)
      expect([rowsOf(grid), columns(grid)]).toEqual([10, 10])
      expect(readout(panel)).toBe('9 × 9')
      expect(lit(grid)).toBe(81)
      for (let i = 0; i < 12; i++) pointer(grid, 'pointermove', rowsOf(grid), columns(grid))
      expect([rowsOf(grid), columns(grid)]).toEqual([15, 15])
      click(button('Table'))
      panel = openMenu('Table')
      grid = gridOf(panel)
      expect([rowsOf(grid), columns(grid)]).toEqual([8, 8])
    })

    it('tablePicker sets the cells shown at first and the maximum (cut to 100 x 20, a maximum below the first size is raised), and false leaves the grid out', () => {
      toolbar = createToolbar({ element: host, editor, tablePicker: { rows: 4, cols: 5, maxRows: 6, maxCols: 5 } })
      editor.tiptap.commands.setTextSelection(2)
      let grid = gridOf(openMenu('Table'))
      expect([rowsOf(grid), columns(grid)]).toEqual([4, 5])
      for (let i = 0; i < 6; i++) pointer(grid, 'pointermove', rowsOf(grid), columns(grid))
      expect([rowsOf(grid), columns(grid)]).toEqual([6, 5])
      toolbar.destroy()
      toolbar = createToolbar({ element: host, editor, tablePicker: { rows: 500, cols: 50, maxRows: 2, maxCols: 'x' as never } })
      grid = gridOf(openMenu('Table'))
      expect([rowsOf(grid), columns(grid)]).toEqual([100, 20])
      for (let i = 0; i < 3; i++) pointer(grid, 'pointermove', rowsOf(grid), columns(grid))
      expect([rowsOf(grid), columns(grid)]).toEqual([100, 20])
      toolbar.destroy()
      toolbar = createToolbar({ element: host, editor, tablePicker: false })
      const panel = openMenu('Table')
      expect(panel.querySelector('.ddt-tb-picker')).toBeNull()
      expect(panel.classList.contains('ddt-tb-panel-tall')).toBe(false)
      expect(menuItem(panel, 'Insert table\u2026')).toBeTruthy()
    })

    it('labels.tablePicker and labels.tablePickerSize change the texts', () => {
      toolbar = createToolbar({ element: host, editor, labels: { tablePicker: 'Größe wählen', tablePickerSize: '{cols} Spalten, {rows} Zeilen' } })
      editor.tiptap.commands.setTextSelection(2)
      const panel = openMenu('Table')
      const grid = gridOf(panel)
      expect(grid.getAttribute('aria-label')).toBe('Größe wählen')
      pointer(grid, 'pointermove', 2, 3)
      expect(readout(panel)).toBe('3 Spalten, 2 Zeilen')
    })

    it('the arrow keys choose the size and Enter inserts it; the arrow keys of the menu leave the grid alone', async () => {
      toolbar = createToolbar({ element: host, editor })
      editor.tiptap.commands.setTextSelection(2)
      const panel = openMenu('Table')
      const grid = gridOf(panel)
      grid.focus()
      const key = (name: string): void => {
        grid.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
      }
      key('ArrowDown') // the first arrow key chooses 1 x 1
      expect(readout(panel)).toBe('1 \u00d7 1')
      key('ArrowDown')
      key('ArrowRight')
      key('ArrowRight')
      expect(readout(panel)).toBe('2 \u00d7 3')
      key('ArrowDown')
      key('ArrowLeft')
      expect(readout(panel)).toBe('3 \u00d7 2')
      expect(host.ownerDocument.activeElement).toBe(grid) // the menu's own arrow handling did not move the focus to an entry
      key('Enter')
      await tick()
      expect(tablesIn()[0]!.content!.length).toBe(3)
      expect(tablesIn()[0]!.content![0]!.content!.length).toBe(2)
    })

    it('is greyed out like "Insert table" at the depth limit (and does nothing), and the entry below stays', async () => {
      toolbar = createToolbar({ element: host, editor, tableMaxDepth: 1 })
      editor.tiptap.commands.setTextSelection(2)
      insertFromForm()
      await tick()
      expect(tablesIn().length).toBe(1)
      const panel = openMenu('Table')
      expect(panel.querySelector('.ddt-tb-picker')!.classList.contains('ddt-tb-picker-off')).toBe(true)
      const grid = gridOf(panel)
      expect(grid.getAttribute('aria-disabled')).toBe('true')
      pointer(grid, 'pointermove', 2, 2)
      pointer(grid, 'pointerdown', 2, 2)
      pointer(grid, 'pointerup', 2, 2)
      await tick()
      expect(lit(grid)).toBe(0)
      expect(JSON.stringify(editor.tiptap.getJSON()).match(/"type":"table"/g)!.length).toBe(1)
    })

    it('puts a table in a cell when the pointer lets go there (a table inside a table)', async () => {
      toolbar = createToolbar({ element: host, editor })
      editor.tiptap.commands.setTextSelection(2)
      insertFromForm()
      await tick()
      const grid = gridOf(openMenu('Table'))
      pointer(grid, 'pointerdown', 2, 2)
      pointer(grid, 'pointerup', 2, 2)
      await tick()
      expect((JSON.stringify(editor.tiptap.getJSON()).match(/"type":"table"/g) ?? []).length).toBe(2)
    })
  })

  it('merges and splits cells: merge needs two or more selected cells, split only works on a merged cell', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.tiptap.commands.setTextSelection(2)
    insertFromForm()
    await tick()
    const cellPositions = (): number[] => {
      const out: number[] = []
      editor.tiptap.state.doc.descendants((node, pos) => {
        if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') out.push(pos)
      })
      return out
    }
    const firstRow = (): { type: string; attrs?: { colspan?: number } }[] =>
      (editor.tiptap.getJSON().content!.find((n) => n.type === 'table') as { content: { content: never[] }[] }).content[0]!.content
    const selectCells = (from: number, to: number): void => {
      const { state, view } = editor.tiptap
      view.dispatch(state.tr.setSelection(CellSelection.create(state.doc, from, to)))
    }
    const state = (): { merge: boolean; split: boolean } => {
      const panel = openMenu('Table')
      const out = { merge: !menuItem(panel, 'Merge cells').disabled, split: !menuItem(panel, 'Split cell').disabled }
      click(button('Table')) // close the menu again
      return out
    }

    // The caret is in one cell: nothing to merge, nothing merged to split.
    expect(state()).toEqual({ merge: false, split: false })

    // Two cells selected (what a drag or Shift+click across them makes): merge is on, split is off.
    const [a, b] = cellPositions() as [number, number]
    selectCells(a, b)
    expect(state()).toEqual({ merge: true, split: false })
    click(menuItem(openMenu('Table'), 'Merge cells'))
    await tick()
    expect(firstRow().length).toBe(2)
    expect(firstRow()[0]!.attrs?.colspan).toBe(2)

    // The caret in the merged cell: split is on, merge is off.
    editor.tiptap.commands.setTextSelection(cellPositions()[0]! + 2)
    expect(state()).toEqual({ merge: false, split: true })
    click(menuItem(openMenu('Table'), 'Split cell'))
    await tick()
    expect(firstRow().length).toBe(3)
    expect(firstRow().every((cell) => (cell.attrs?.colspan ?? 1) === 1)).toBe(true)
  })

  it('disables the new controls until the person has focused the text, and in view mode', async () => {
    toolbar = createToolbar({ element: host, editor })
    editor.setEditable(false)
    toolbar.update()
    for (const label of ['Text style', 'Text color', 'Inline code', 'Bullet list', 'Numbered list', 'Decrease indent', 'Increase indent', 'Block quote', 'Horizontal line', 'Table']) {
      expect(button(label).disabled, label).toBe(true)
    }
    await tick()
  })
})
