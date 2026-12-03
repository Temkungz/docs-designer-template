// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentEditor, type DocumentEditor } from '../../src/core/index.js'
import { createToolbar, DEFAULT_FONTS, type Toolbar } from '../../src/toolbar/index.js'
import { registerToolbar, DocsDesignerTemplateElement } from '../../src/element/index.js'
import { stubRangeRects } from './jsdom-layout-stub.js'

stubRangeRects()

let host: HTMLElement
let page: HTMLElement
let editor: DocumentEditor
let toolbar: Toolbar | undefined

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

  it('writes the font size at the caret next to the size icon', async () => {
    toolbar = createToolbar({ element: host, editor, items: ['fontSize'] })
    const size = button('Font size').querySelector('.ddt-tb-size')!
    expect(size.textContent).toBe('')
    selectAll()
    click(menuItem(openMenu('Font size'), '24 pt'))
    await tick()
    expect(size.textContent).toBe('24')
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
    expect(menuItem(panel, '1.3').getAttribute('aria-checked')).toBe('true')
    click(menuItem(panel, '2'))
    expect(editor.getLayout().lineHeight).toBe(2)
  })

  it('sets the margins of the page', () => {
    toolbar = createToolbar({ element: host, editor })
    click(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)'))
    expect(editor.getLayout().marginsMm).toEqual({ top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 })
    expect(menuItem(openMenu('Page margins'), 'Narrow (12.7 mm)').getAttribute('aria-checked')).toBe('true')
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

  it('keeps the toolbar in step with the mode attribute and is removed with the element', async () => {
    registerToolbar(createToolbar)
    const el = document.createElement('docs-designer-template') as DocsDesignerTemplateElement
    el.toolbar = true
    document.body.append(el)
    const bold = el.querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!
    expect(bold.disabled).toBe(false)
    el.mode = 'view'
    expect(bold.disabled).toBe(true)
    click(el.querySelector('button[aria-label="Edit"]')!)
    expect(el.mode).toBe('edit')
    expect(bold.disabled).toBe(false)
    el.remove()
    expect(document.head.querySelector('style[data-ddt-toolbar]')).toBeNull()
  })
})
